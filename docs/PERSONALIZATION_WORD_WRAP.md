# Opt-in word wrapping

The local adapter advertises a new engine under `wrap_engines`. Existing pinned requests go to the unchanged provider; no file in the legacy engine digest changes. A legacy pin with a wrap setting is refused. New-engine requests accept `wrap_policy: off | words` (off by default).

Words preserves a practical single line: its measured fitted em must reach the saved preferred `font_size_mm` and pass existing printability checks. Otherwise enumerate every subset of internal ASCII-space word boundaries, preserving explicit newlines and the legacy CR/pipe normalization. Never split a word. Measure the existing shaped glyph contours, kerning, extrema, alignment and line spacing; choose greatest valid em, then fewer breaks, then numerically earlier scalar break indices. Fixed size never shrinks. Original customer text remains unchanged.

The exact search supports eight soft boundaries (256 partitions). Printability checks run in candidate order, with at most four morphology checks; exhausting either budget returns `wrap_budget`, never an approximate successful layout. Add explicit newlines to reduce the search. This is not obstacle-aware layout: native CAD must reject actual lettering crossing a hole or another body.

The result includes `layout`: policy, original UTF-8 text SHA-256, normalized text, scalar soft-break indices, resolved text, effective em, bounds and SHA-256 of JSON `[policy, original_text_sha256, normalized_text, soft_breaks, text]`. Outline identity also covers the engine, contours and complete result. CAD checks that the receipt reconstructs the exact chosen text before publishing geometry.

Validation: seven new/local-adapter tests pass, including every available font, exact legacy output compatibility, repeatability, explicit/empty lines, spacing, unbreakable words, fixed overflow and budget/printability refusal. Existing outline/region/provider/Carter One suites: 21 pass. No font binary, production source, deployment or installed provider changed.

Run `node --test tests/personalization-wrap.test.mjs tests/personalization-local.test.mjs` and the existing four personalization suites. The paired CAD draft contains native and browser acceptance on a private Farkle copy.

## Review follow-up — 2026-12-02

Frozen legacy/off pins dispatch straight to the original validating provider (two child processes including its font catalog). New-engine requests use three children including catalog discovery, and stage font bytes once. Measured candidate contours are reused directly with the existing morphology checks; no provider process per candidate and no cross-request cache. A practical one-line candidate is validated before enumerating alternatives. Exact old-pin output and every available font’s resolved-layout contours, bounds, size and printability match the original provider on the explicit resolved lines. New/off contours match, but the new engine/outline identity deliberately differs.

Local instrumented latency in milliseconds (first fresh process / median next two fresh processes with warm filesystem accesses):

| Request | First | Warm median |
|---|---:|---:|
| Original legacy baseline | 437 | 428 |
| Legacy/off through this adapter | 421 | 429 |
| New/off | 526 | 616 |
| Practical one-line words | 557 | 465 |
| Two-line Farkle | 703 | 657 |
| Multiple layouts | 654 | 759 |
| Budget refusal | 538 | 579 |

This is not a cold-disk benchmark or a resident service. Earlier pre-optimization measurements were taken under different machine load and are diagnostic, not a controlled speedup ratio. Ordinary legacy requests retain the original two-child path. The removed five-child dispatch and repeated candidate subprocesses were avoidable overhead. Search exhaustion returns `wrap_budget`. CAD and the adapter retain 15-second outer timeouts; timeout fails closed, never accepts an incomplete search. Descendant process-tree cancellation was not demonstrated.

The paired CAD editor explicitly selects a capable engine when enabling words; disabling retains that pin. Existing legacy/off documents do not migrate. Font capability is per exact font bytes and engine; unavailable revisions fail with instructions to turn wrapping off or select a supported revision. See PPP #93 for receipt/digest and 75×16 versus 75×30 provenance. Full six-file provider suite: 28 passed; enhanced wrap suite: 3 passed. Installed provider and production documents remain untouched.
