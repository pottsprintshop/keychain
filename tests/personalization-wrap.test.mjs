import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const local=fileURLToPath(new URL('../scripts/personalization-local.mjs',import.meta.url));
const legacy=fileURLToPath(new URL('../scripts/personalization-provider.mjs',import.meta.url));
const call=(script,r)=>{const p=spawnSync(process.execPath,[script,...(r===undefined?['--catalog']:[])],{input:r===undefined?undefined:JSON.stringify(r),encoding:'utf8',timeout:20000});assert.ok(p.stdout,p.stderr);return JSON.parse(p.stdout);};
const catalog=call(local),old=call(legacy);
const request=(id='bungee',text='Benedict Cucumberpatch')=>({version:2,text,font_id:id,font_sha256:catalog.fonts.find(f=>f.id===id).sha256,engine_sha256:catalog.engine_sha256,width_mm:75,height_mm:30,margin_mm:2,font_size_mm:18,minimum_font_size_mm:2.5,fit:'scale_to_fit',align:'center',vertical_align:'middle',line_spacing:1,minimum_stroke_mm:.15,minimum_ink_height_mm:1,wrap_policy:'words'});
test('legacy pins retain exact outlines and refuse the new option',()=>{
 const {wrap_policy,...r}=request();r.engine_sha256=old.engine_sha256;
 assert.deepEqual(call(local,r),call(legacy,r));
 assert.equal(call(local,{...r,wrap_policy:'words'}).error,'wrap_unavailable');
});
test('every available font wraps from measured geometry, repeatably, without editing input',()=>{
 for(const f of catalog.fonts){
  const r=request(f.id),out=call(local,r);assert.equal(out.ok,true,JSON.stringify({font:f.id,out}));
  assert.equal(out.result.layout.text,'Benedict\nCucumberpatch');assert.equal(out.result.line_count,2);
  assert.equal(out.result.layout.normalized_text,r.text);assert.deepEqual(out.result.layout.soft_breaks,[8]);
  const explicit=call(local,{...r,text:'Benedict\nCucumberpatch'});assert.equal(explicit.ok,true);
  assert.equal(explicit.result.font_size_mm,out.result.font_size_mm);
  const {wrap_policy,...legacyRequest}=r;
  const prior=call(local,{...legacyRequest,text:out.result.layout.text,engine_sha256:old.engine_sha256});assert.equal(prior.ok,true);
  for(const key of ['contours','bounds','font_size_mm','line_count','printability'])assert.deepEqual(out.result[key],prior.result[key]);
  const off=call(local,{...legacyRequest,wrap_policy:'off'});assert.equal(off.ok,true);
  const priorOff=call(local,{...legacyRequest,engine_sha256:old.engine_sha256});assert.equal(priorOff.ok,true);
  for(const key of ['contours','bounds','font_size_mm','line_count','printability'])assert.deepEqual(off.result[key],priorOff.result[key]);
  assert.deepEqual(call(local,r),out);
 }
});
test('short and unbreakable text, fixed size, whitespace and explicit lines',()=>{
 for(const text of ['Amy','Unbreakableword','Amy\r\n\r\nBo','Amy | Bo','Amy  Bo']){
  const r=request('bungee',text),out=call(local,r);assert.equal(out.ok,true,JSON.stringify(out));
  assert.equal(out.result.layout.original_text_sha256.length,64);
  if(text==='Amy')assert.deepEqual(out.result.layout.soft_breaks,[]);
  if(text.includes('\r'))assert.equal(out.result.layout.text,'Amy\n\nBo');
 }
 const fixed=call(local,{...request(),fit:'fixed',font_size_mm:5});assert.equal(fixed.ok,true);assert.equal(fixed.result.font_size_mm,5);
 assert.equal(call(local,{...request(),fit:'fixed',font_size_mm:100}).error,'overflow');
 assert.equal(call(local,request('bungee','one two three four five six seven eight nine ten')).error,'wrap_budget');
 assert.equal(call(local,{...request('bungee','one two three four five six seven eight nine ten'),font_size_mm:1,minimum_stroke_mm:2}).error,'wrap_budget');
 assert.equal(call(local,request('bungee','')).error,'empty_text');
 assert.equal(call(local,{...request(),minimum_stroke_mm:2}).ok,false);
 assert.equal(call(local,{...request(),version:3}).error,'unsupported_version');
 assert.equal(call(local,{...request(),minimum_stroke_mm:-1}).error,'invalid_printability');
});
