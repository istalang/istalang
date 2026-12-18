---
status: done
---
PHASE p2i — done
SHIPPED:
- S8 · B850: `json.parse` refuses an object naming one key twice, equal values included, at any
  depth (codec.ts: the pre-parse depth scan also collects each object's keys; reported after the
  parse, so text that isn't JSON is refused as such). B851: a whole number written with a fraction
  or an exponent, beyond the safe range and within a double's, reads exactly as an `Int` from its
  digits and exponent. Both `failing` marks in json.test.ista are gone.
- S2 · D7: Float text writes `-0.0` (text-forms.ts), so `toString` → `parse` round-trips.
- S3 · D8: `DateTime.parse` reads a date and a time to the second, with up to three fraction
  digits, alone. It goes through `_wallClock`, the reader `Time.parse` uses up to its offset
  (time.ista). The TS shape regex, `readPlain`, the `DateTime._read` native and `itemStruct` are
  gone.
- S4 · D9: `t.format(z)` writes a seconds offset (`+00:53:28`) where it isn't whole minutes, and
  `Time.parse` reads it back to the same instant.
- S5 · D10, D11: `n * d`, `t - t`, `t - d`, `d - d`, `-d`, and `d / n`, which truncates and panics
  on 0 (time.ista).
- S7 · D13: `indexOf`/`lastIndexOf` take `from` on String (strings.ista) and Array (prelude.ista),
  both through the range subscript `self[0..from]`. A negative `from` counts from the end; a last
  search from before the start gives -1.
- S1 · D6, S6 · D12: spec statements, with each example pinned as a std test (math, regex).
- §19.1–§19.3 state each rule. Qp3i-7, 9, 11, 13, 14, 15 are deleted from spec-questions.md, and
  tracker rows B850 and B851 are deleted.
DEVIATED:
- S8's "reads exactly as an `Int` from its digits and exponent" holds within a double's range only.
  §19.2 already refused `1e400` (p1h, Qp3i-19), so §19.2, codec.ts's banner and
  json-numbers.test.ista now say so: plain digits are exact at any size, while a fraction or an
  exponent past a double's range is refused. Reading `1e400` exactly would need an exponent cap,
  since `1e999999999` would exhaust memory. QA raised it as a violation, the reviewer as a question.
  Both accepted the stated rule.
- `DateTime.parse` now refuses a fraction past three digits (`.000000`), which Temporal accepted,
  as `Time.parse` already did.
PLAN IMPACT: none.
DEFERRED: none.
DEBT FILED: none. B909 (filed by the review) is paid here, on the lead's request: the codec owns
  the Int/Float decision. `decodeJson(text, deepest, 'exact')` gives every number whose written
  value is whole as a bigint and every other as a number. `json.parse` (`jsonOfText`) reads text's
  numbers by `typeof` alone, while a host's plain values keep "whole is an Int" (`hostNumbers`).
  Avro's untyped JSON (`json-type.ts`) decodes `exact` too, no longer through `exactIntegers`.
  Visible change: `1e-400` reads as `0.0`, a Float, its written value not whole (§19.2 and
  json-numbers.test.ista updated). Std test red first: `12345678901234567890.5` gave
  `int:12345678901234567168`. Tracker row B909 deleted.
QA (kezile, r44), round 1: "VERDICT: fail — design.md § S8 · B851 … Whole numbers past a double's
  range (about 1.8e308) still go through `Number(text)` … `json.parse<Int>("1e400")` is `err` …
  Any fix has to cap the exponent." Added a regex `$nn` case (kept) and an `it.fails` codec case,
  now replaced by the stated rule's test. Recheck a56628d7a: "VERDICT: pass … Earlier violation
  (B851 …): resolved as an ambiguity, not fixed. The commit now says in §19.2 that a JSON number is
  read exactly at any size when written as plain digits, and within a double's range when written
  with a fraction or exponent … `DateTime.parse` now goes through the one wall-clock reader that
  `Time.parse` uses. Every case I probed gave the intended result … Array `indexOf` and
  `lastIndexOf` agree with JavaScript on 15 cases … Root causes: none left."
REVIEW (filevo, r43), round 1: "changes required — 1. DateTime.parse now checks its text's shape
  with a new TS regex … time.ista already reads this exact grammar … 2. Array `indexOf`/`lastIndexOf`
  work out the negative-`from` offset and the clamping by hand … nits: `seconds * 1000`; `opened`
  reads as a pure query; task.yaml churn. CORRECTNESS: the duplicate-key scan runs before the parser
  … QUESTION: `1e400` … state it." Recheck a56628d7a: "approve. All findings closed: DateTime.parse
  now reads through the shared .ista _wallClock (regex, readPlain, DateTime._read and itemStruct
  gone; the year range is bounded by _withinDates); Array indexOf/lastIndexOf take their bounds from
  the range subscript as strings do; _millisecondsPerSecond used; duplicate key reported after parse;
  scan helpers renamed; task.yaml churn reverted; the JSON number bound is stated in spec, banner and
  conformance. B909 is filed in the tracker as debt."
RISK:
- `-0.0` text changes what any program printing a negative zero shows. The math oracle test is
  updated; goldens that print a float zero weren't seen to change (conformance 4040 pass), but the
  slow tier wasn't run.
- `lastIndexOf` with no `from` copies the array once (the range subscript) before scanning.
- Lint: clean but for `docs/work/kit-checker-gaps/task.yaml`'s formatting (the lead's file; I
  reverted my reformat of it). Cohesion: one hit that predates the phase, the
  `--contract src/compiler/syntax/tree/node.ts` entry.
## B909 recheck (0b3aa71d3)
REVIEW (filevo): "approve. B909 is fixed at its root: the codec alone decides whether a number is
  whole, from its text ("exact" numbers, a typed decoder table), and json-values no longer reads
  that from the double for text. Host values keep their own rule, stated in code. Avro payloads now
  use the same exact decoder instead of exactIntegers after the fact. The spec, the conformance test
  (1e-400 reads as 0.0) and the tracker row are all updated. Lint is clean and callers match."
QA (kezile): "VERDICT: pass … whether a JSON number is whole is now decided once, in the codec, from
  its written text … `-0` still reads as `0`, and `1e400` is still refused. `0e99999999` and
  `1e-99999999` return at once without building a huge digit string … No new findings and no root
  causes."
