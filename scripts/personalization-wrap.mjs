// New engine only: the legacy provider and every file in its digest remain frozen.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {parseFont,flattenContour} from '../js/layout.js';
import {layoutPersonalization,normalizePersonalizationText,contourBounds,PersonalizationError} from '../js/personalization.js';
const sha=b=>createHash('sha256').update(b).digest('hex');
const fail=code=>{throw new PersonalizationError(code);};
function oldCall(request){
 const r=spawnSync(process.execPath,[fileURLToPath(new URL('./personalization-provider.mjs',import.meta.url)),...(request===undefined?['--catalog']:[])],{input:request===undefined?undefined:JSON.stringify(request),encoding:'utf8',timeout:15000,maxBuffer:8*1024*1024});
 if(r.error||r.signal||!r.stdout)fail('provider_unavailable');
 return {raw:r.stdout,status:r.status,value:JSON.parse(r.stdout)};
}
export function wrapCandidates(font,request,alternatives=false){
 const {wrap_policy,minimum_stroke_mm,minimum_ink_height_mm,engine_sha256,...layout}=request;
 const normalized=normalizePersonalizationText(request.text),chars=[...normalized];
 const base={...layout,version:1,text:normalized};
 const candidates=[];
 const measure=(text,breaks)=>{
  try{const out=layoutPersonalization(font,{...base,text});candidates.push({text,breaks,size:out.font_size_mm,result:out});}
  catch(e){if(!(e instanceof PersonalizationError)||!['overflow','minimum_font_size'].includes(e.code))throw e;}
 };
 measure(normalized,[]);
 if(wrap_policy==='off')return candidates;
 const practical=candidates.length&&candidates[0].size>=request.font_size_mm-1e-9;
 if(practical&&!alternatives){candidates[0].practical=true;return candidates;}
 const boundaries=[];
 for(let i=1;i<chars.length-1;i++)if(chars[i]===' '&&chars[i-1]!==' '&&chars[i-1]!=='\n'){
  let end=i+1;while(chars[end]===' ')end++;
  if(end<chars.length&&chars[end]!=='\n')boundaries.push([i,end]);
 }
 // Exhaustive partitions, bounded to 256 layouts; refuse instead of returning a heuristic result.
 if(boundaries.length>8)fail('wrap_budget');
 for(let mask=1;mask<2**boundaries.length;mask++){
  const breaks=boundaries.filter((_,i)=>mask&(1<<i));let text='',start=0;
  for(const [a,b] of breaks){text+=chars.slice(start,a).join('')+'\n';start=b;}
  text+=chars.slice(start).join('');measure(text,breaks.map(([a])=>a));
 }
 return candidates.sort((a,b)=>{
  if(practical&&Boolean(a.breaks.length)!==Boolean(b.breaks.length))return a.breaks.length?1:-1;
  return b.size-a.size||a.breaks.length-b.breaks.length||a.breaks.reduce((d,n,i)=>d||n-b.breaks[i],0);
 });
}
async function checkPrintability(result,request){
 const {minimum_stroke_mm,minimum_ink_height_mm}=request;
 globalThis.self=globalThis;
 if(!globalThis.navigator)Object.defineProperty(globalThis,'navigator',{value:{userAgent:'chrome',appName:'Netscape'}});
 const {thinAndGaps}=await import('../js/print.js');
 const {toPath,unionTree,treeToPolys,polyArea}=await import('../js/clip.js');
 if([...new Set(result.contours.map(c=>c.line))].some(line=>contourBounds(result.contours.filter(c=>c.line===line)).h<minimum_ink_height_mm-1e-7))fail('minimum_ink_height');
 const polys=treeToPolys(unionTree(result.contours.map(c=>toPath(flattenContour(c,.005))))),{thin,gaps}=thinAndGaps(polys,minimum_stroke_mm);
 if(thin.length)fail('thin_strokes');if(gaps.length)fail('narrow_gaps');
 if(polys.some(p=>Math.abs(polyArea(p.outer))-p.holes.reduce((s,h)=>s+Math.abs(polyArea(h)),0)<minimum_stroke_mm**2))fail('tiny_islands');
 result.version=2;result.printability={minimum_stroke_mm,minimum_ink_height_mm,tolerance_mm:.005,ignored_tip_area_mm2:.12};
}

try{
 const old=oldCall();if(old.status)fail('provider_unavailable');
 const engine=sha(JSON.stringify({version:1,provider:old.value.engine_sha256,wrap:sha(await readFile(new URL(import.meta.url)))}));
 const catalog={...old.value,engine_sha256:engine,supported_engine_sha256:[...old.value.supported_engine_sha256,engine],wrap_engines:[engine],fonts:old.value.fonts.map(f=>({...f,supported_engine_sha256:[...f.supported_engine_sha256,engine]}))};
 if(process.argv.includes('--catalog'))process.stdout.write(JSON.stringify(catalog));
 else{
  const chunks=[];let size=0;for await(const c of process.stdin){size+=c.length;if(size>16384)fail('request_budget');chunks.push(c);}
  const r=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!r||Array.isArray(r)||r.version!==2)fail('unsupported_version');
  if(r.engine_sha256!==engine){
   if(r.wrap_policy!==undefined)fail('wrap_unavailable');
   const out=oldCall(r);process.stdout.write(out.raw);process.exitCode=out.status;
  }else{
   if(!['off','words'].includes(r.wrap_policy??'off'))fail('invalid_layout');
   for(const n of [r.minimum_stroke_mm,r.minimum_ink_height_mm])if(typeof n!=='number'||!Number.isFinite(n)||n<=0||n>100)fail('invalid_printability');
   const policy=r.wrap_policy??'off',font=catalog.fonts.find(f=>f.id===r.font_id);
   if(!font||font.sha256!==r.font_sha256)fail('font_revision_mismatch');
   const registry=JSON.parse(await readFile(new URL('./personalization-local-fonts.json',import.meta.url)));
   const bundled={bangers:'Bangers-Regular.ttf',bungee:'Bungee-Regular.ttf','lilita-one':'LilitaOne-Regular.ttf','luckiest-guy':'LuckiestGuy-Regular.ttf','titan-one':'TitanOne-Regular.ttf'};
   const bytes=await readFile(bundled[r.font_id]?new URL('../fonts/'+bundled[r.font_id],import.meta.url):join(process.env.KEYCHAIN_PERSONALIZATION_FONTS_DIR||join(homedir(),'Library/Fonts'),registry[r.font_id].filename));
   if(sha(bytes)!==r.font_sha256)fail('font_revision_mismatch');
   const parsed=parseFont(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
   const candidates=wrapCandidates(parsed,{...r,wrap_policy:policy});let result,last='overflow';
   let attempts=0;
   for(const candidate of candidates){
    if(++attempts>4)fail('wrap_budget');
    try{await checkPrintability(candidate.result,r);}
    catch(e){
     if(!(e instanceof PersonalizationError)||!['minimum_ink_height','thin_strokes','narrow_gaps','tiny_islands'].includes(e.code))throw e;
     last=e.code;
     if(candidate.practical)candidates.push(...wrapCandidates(parsed,{...r,wrap_policy:policy},true).filter(c=>c.breaks.length));
     continue;
    }
    result=candidate.result;
    const layout={policy,original_text_sha256:sha(r.text),normalized_text:normalizePersonalizationText(r.text),soft_breaks:candidate.breaks,text:candidate.text,font_size_mm:result.font_size_mm,bounds:result.bounds};
    layout.sha256=sha(JSON.stringify([layout.policy,layout.original_text_sha256,layout.normalized_text,layout.soft_breaks,layout.text]));result.layout=layout;break;
   }
   if(!result)fail(last);
   result.engine_sha256=engine;const {outline_sha256,...content}=result;result.outline_sha256=sha(JSON.stringify(content));
   process.stdout.write(JSON.stringify({ok:true,result}));
  }
 }
}catch(e){process.stdout.write(JSON.stringify({ok:false,error:e instanceof PersonalizationError?e.code:'outline_generation_failed'}));process.exitCode=1;}
