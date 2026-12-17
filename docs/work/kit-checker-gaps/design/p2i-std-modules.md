---
description: kit-checker-gaps design, Std modules (P2i, `src/stdlib`, `definition/formats/codec.ts`, §19.2–19.3) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Std modules (P2i, `src/stdlib`, `definition/formats/codec.ts`, §19.2–19.3)

Each decision is stated in §19.2 with a std test; code changes stay in `.ista` where they can.
- **S1 · D6 (spec only).** `min`/`max`/`clamp` are the generic `Comparable` rule
  (`math.ista`, `if other < self: other else: self`): comparisons with NaN are false, the first of
  equal arguments wins, a NaN bound never panics. §19.2's examples are corrected:
  `min(NaN, 1.0)` is NaN, `min(1.0, NaN)` is 1.0.
- **S2 · D7.** Float text writes `-0.0` (`stdlib/math/text-forms.ts` `primitiveText`, today
  `String(-0)`), so `toString` → `parse` round-trips; JSON keeps Qp3i-19 (`-0` reads as `0`).
- **S3 · D8.** `DateTime.parse` reads only a date-time with an optional fraction; an offset, a zone
  or a bare date is an `Err` (a shape check before Temporal, `time/zones.ts`).
  `program-interface-schemas.test.ts` moves to a plain date-time.
- **S4 · D9.** `t.format(z)` writes a seconds offset (`+00:53:28`) when the offset isn't whole
  minutes, and `Time.parse` reads it: the round trip is exact.
- **S5 · D10, D11.** `time.ista` declares, beside `op_add`/`op_multiply`: `Int * Duration`,
  `Time - Time -> Duration`, `Time - Duration -> Time`, `Duration - Duration`, unary `-Duration`,
  `Duration / Int` (truncating toward zero, panicking on 0, as Int `div` does). §19.2 lists them.
- **S6 · D12 (spec only).** `replace` expands JavaScript's whole replacement set (`$&`, `$n`,
  `$nn` with JS's fallback, `$<name>`, `$$`, `` $` ``, `$'`); `split` never includes groups.
- **S7 · D13 (Qp3i-14's `from`).** `indexOf` and `lastIndexOf` take `from` on `String`
  (`strings.ista`) and `Array` (`prelude.ista`), JavaScript's signatures; a negative `from` counts
  from the end, the language's index rule (strings clamp it to 0 today: changed). `startsWith`'s
  position and `split`'s limit stay out (ranges cover them), stated.
- **S8 · B850.** `json.parse` refuses an object naming a key twice, equal values included
  (§19.2); the duplicate check lives in the reader (`codec.ts`), and `json-values.ts`'s banner
  states the rule. **B851.** A number whose decimal value is whole reads exactly as an `Int` from
  its digits and exponent (BigInt), not through `Number(text)` (`codec.ts` `decodeNumber`). Both
  `failing` marks in `json.test.ista` go.
