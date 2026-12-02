# Opt-in word wrapping

The local adapter advertises a new engine under `wrap_engines`. Existing pinned requests go to the unchanged provider; no file in the legacy engine digest changes. A legacy pin with a wrap setting is refused. New-engine requests accept `wrap_policy: off | words` (off by default).

Words preserves a practical single line: its measured fitted em must reach the saved preferred `font_size_mm` and pass existing printability checks. Otherwise enumerate every subset of internal ASCII-space word boundaries, preserving explicit newlines and the legacy CR/pipe normalization. Never split a word. Measure the existing shaped glyph contours, kerning, extrema, alignment and line spacing; choose greatest valid em, then fewer breaks, then numerically earlier scalar break indices. Fixed size never shrinks. Original customer text remains unchanged.

The exact search supports eight soft boundaries (256 partitions). Printability checks run in candidate order, with at most four provider checks; exhausting either budget returns `wrap_budget`, never an approximate successful layout. Add explicit newlines to reduce the search. This is not obstacle-aware layout: native CAD must reject actual lettering crossing a hole or another body.

The result includes `layout`: policy, original UTF-8 text SHA-256, normalized text, scalar soft-break indices, resolved text, effective em, bounds and SHA-256 of JSON `[policy, original_text_sha256, normalized_text, soft_breaks, text]`. Outline identity also covers the engine, contours and complete result. CAD checks that the receipt reconstructs the exact chosen text before publishing geometry.

Validation: seven new/local-adapter tests pass, including every available font, exact legacy output compatibility, repeatability, explicit/empty lines, spacing, unbreakable words, fixed overflow and budget/printability refusal. Existing outline/region/provider/Carter One suites: 21 pass. No font binary, production source, deployment or installed provider changed.

Run `node --test tests/personalization-wrap.test.mjs tests/personalization-local.test.mjs` and the existing four personalization suites. The paired CAD draft contains native and browser acceptance on a private Farkle copy.
