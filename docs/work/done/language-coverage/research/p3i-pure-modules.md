---
description: raw coverage map of §19.2's pure std modules (time, math, decimal, strings, regex, crypto, random) plus the module intro and the time example; each clause as an atomic rule with covered/thin/missing status, evidence, untested boundaries, peer-suite ideas, spec gaps and misplaced tests
status: active
last_updated: 2026-12-15
tags: [research, testing, coverage, conformance, stdlib]
---

# p3i: §19.2 pure modules, rule-by-rule coverage

Scope: `docs/spec/19-standard-library/02-standard-modules.md`, the intro paragraph, the rows `time`, `math`, `decimal`, `strings`, `regex`, `crypto` and `random`, and the time code example. Read on 2026-12-15 at `b813e4931`.

Path shorthands: `std/` = `src/stdlib/`, `conf/` = `test/conformance/`. The module suites are `std/<m>/<m>.test.ista`. Each test is cited by its title.

Status: **covered** means accepted and rejected/boundary behaviour asserted (unit, suite or property). **thin** means happy path only, one sample, incidental, or enforced only by lint. **missing** means no assertion found.

Totals: **142 rules: 110 covered, 23 thin, 9 missing.** No §19.2 file exists in `conf/19-standard-library/02-standard-modules/` yet (`conf/uncovered-sections.ts:36` lists it for p3i). Every module rule is tested beside the module in `std/`. Per test/AGENTS.md, a module's compile errors go in `conf/`; its run-time suites stay beside it.

## Intro paragraph

| # | Rule | Status | Evidence |
|---|---|---|---|
| I1 | "An explicit import can bind a module as a namespace, `import * as time from '/std/time'`" | covered | Used everywhere, e.g. `conf/15-concurrency/02-futures-and-resolvers/delays.ista`, `conf/13-modules-and-packages/01-modules/adl.ista` |
| I2 | "A std module's path is `/std/<name>`" | covered | `std/stdlib-loader.test.ts`: "loads a std module by its path under the std root", "answers no path but those of its table" (fast-check over any name), "names the same module from any importer" |
| I3 | "Pure modules are plain code…; runtime-backed ones declare externs the runtime implements" | covered | `std/natives.test.ts` (every callable extern has a native, none left over); `std/std-modules.test.ts` "all load…", "check without a diagnostic" |
| I4 | "Nothing in it reaches a file system, shell, environment, network or reflection" | thin | Lint only: `.dependency-cruiser.mjs` leaves `stdlib` out of `nodeLayers` (so it can't import Node core) and has rule `live-reaches-node`. No test asserts that no std extern does I/O, and nothing stops a native from calling `fetch` or `globalThis` |
| I5 | "a workflow affects the outside world only through externs its operator provides" | thin | §17.2/§17.3 own it: `src/cli/commands/run-host.test.ts`. Nothing ties it to the std |

Untested boundaries: importing `/std/nosuch`, `/std/Time` (case) or `/std/time.ista` from a program as a conformance diagnostic. The std's `_endings` is internal (§13.2, not p3i).

## time

| # | Rule | Status | Evidence / what it asserts |
|---|---|---|---|
| T1 | `now()` | covered | `conf/15-concurrency/02-futures-and-resolvers/delays.ista` (elapsed ≥ 20 after two 10ms delays); `std/testing/testing.test.ista` FakeClock "stands still at its start until advanced" |
| T2 | `at(t)` "the runtime's only time primitive" | covered | `conf/15-concurrency/02-futures-and-resolvers/timer-order.ista` (live `time.at` in `futures.first` and `select`); `conf/15-concurrency/01-slots/timer-readied-context.ista` (ista `at`); `std/testing/testing.ista` `withClock` mocks only `now` and `at` and every timer follows |
| T3 | `delay(d)`, "which is `at(now() + d)`" | covered | `std/testing/testing.test.ista` "fills a deadline once advanced to it…": `delay(1 day)` under mocked `now` and `at` fires at exactly 86_400_000 and not 1 ms before |
| T4 | both "generic over their mark, `K fn delay<K in Persistence>`…, so a timer is of the kind of the code making it" | covered | `src/compiler/proposal-8-behaviour.test.ts` "a timer is of a kind, so unmarked code makes none" (rejects `fn x(): _ = time.delay(1s)` with oneKindOfEither) and "`time.delay` in live code is a live timer" (no commits); `src/compiler/checker/rules/kinds/kinds.test.ts:55` (ista default `time.delay(5s)`) |
| T5 | `t + d` | covered | `conf/13-modules-and-packages/01-modules/adl.ista` (`start + 1s`); `timer-order.ista` (`start + 6ms`); `testing.ista` `advance` |
| T6 | `d + d` | **missing** | No `Duration + Duration` anywhere (searched `*.ista` and `*.ts`) |
| T7 | `d * n` for an `Int` `n` | covered | `time.test.ista` "a duration scales by an int" (×2, ×−1); also `futures.ista` retry `wait * 2` |
| T8 | both `Comparable` "as the milliseconds they hold" | covered | `time.test.ista` "times and durations are ordered as their milliseconds" (`<`, negative durations, `op_compare` = 0); `math.test.ista` "order ints, floats, strings and times" |
| T9 | `Time` `Stringable` "as `Date.toJSON` writes it" | covered | `std/time/iso.test.ts` "write as Date.toJSON does, and read back what they write" (fast-check bigint in ±8.64e15 vs `new Date().toJSON()`) |
| T10 | `Time` `Parsable` in ISO 8601 | covered | `iso.test.ts` "read any text as the oracle does" (near-ISO generator vs `iso-oracle.test-kit.ts` `readTime`), "read an offset and a time without milliseconds, and refuse what names no instant" (24:00, Feb 30, 4-digit fraction, `+24:00`, space separator, date only), "read an instant a Date holds, whatever its offset…" (range edges). Also `conf/08-generics-and-traits/04-built-in-traits/text-forms.ista` |
| T11 | `Duration` `Stringable` "as `Temporal.Duration` does (`PT1H30M`)" | covered | `iso.test.ts` "write as Temporal does, and read back…" (property, ±1e15) |
| T12 | `Duration` `Parsable` | covered | `iso.test.ts` "read any text as the oracle does" (property); "write hours at most, read days, and refuse calendar units and finer than milliseconds" |
| T13 | `Zone`: "an IANA zone, a type the runtime implements that holds the zone's canonical id" | covered | `time.test.ista` "parses IANA names in any case, as one zone with its canonical id" (`String(parsed("europe/berlin")) == "Europe/Berlin"`) |
| T14 | "so `==`… compare zones" | covered | same test: `Zone.parse("europe/berlin") == Ok(berlin())` |
| T15 | "and map keys compare zones" | **missing** | No `Map<Zone, _>` anywhere |
| T16 | read by `Zone.parse(id)` "in any case" | covered | same test (`"europe/berlin"`, `"utc"`); "refuses a name no zone has, and a fixed offset, which no IANA zone is" |
| T17 | "given by `utc()`" | covered | `String(time.utc()) == "UTC"`, `Zone.parse("utc") == Ok(time.utc())` |
| T18 | `DateTime`, no zone, `Stringable` and `Parsable` "as `2026-10-25T13:00:00`" | thin | `time.test.ista` "is written and read as ISO 8601 without a zone": writes one value, reads `.5` fraction, refuses `Z`, Feb 30 and a 4-digit fraction. There is no oracle or property, and the set of accepted forms isn't pinned. `src/cli/program-interface-schemas.test.ts:121` decodes `'2026-10-25T12:00:00+01:00[Europe/Berlin]'` as a DateTime, so offsets and annotations are accepted (see spec issue 2) |
| T19 | `weekday()` "1 is Monday, 7 Sunday" | covered | `time.test.ista` "gives its weekday, 1 for Monday" (both ends: 2026-10-25 → 7, 10-26 → 1) |
| T20 | `addDays(n)` "calendar days, so a wall-clock time survives a change of offset" | covered | "adds calendar days at the same wall-clock time" (+8 across a month; +1 over Berlin's fall-back = 25 h) |
| T21 | `t.inZone(z)` | covered | "reads the zone's wall clock" (Berlin, UTC) |
| T22 | `Time.of(dt, z)` "the earlier of two where a change of offset repeats `dt`" | covered | "of a repeated wall-clock time is the earlier" |
| T23 | "moved forward by the gap where one skips it" | covered | "of a skipped wall-clock time moves forward by the gap" (02:30 → 01:30Z) |
| T24 | "which panics on a date that doesn't exist" | covered | "panics on a date that doesn't exist" (Feb 30, exact message) |
| T25 | `t.format(z)` "ISO 8601 with `z`'s offset (`2026-10-25T13:00:00.000+01:00`)" | thin | "formats with the zone's offset, which Time.parse reads back": one instant, Berlin only |
| T26 | "which `Time.parse` reads" | thin | Same test, one point. There is no property "∀t, z: `Time.parse(t.format(z)) == t`", and `zones.ts` says it fails before standard time (spec issue 5) |
| T27 | "Zone rules are the host's time-zone data, so two hosts… can disagree" | **missing** | Untestable as conformance. `zones.ts` panics "'id' is no IANA time zone on this host" for a snapshot moved to a host lacking the zone, and nothing tests that panic |
| T28 | Code example (`struct Duration`, `struct Time`, `op_add(Time, Duration)`) | thin | It checks clean as a standalone module (`src/compiler/checker/check.test.ts` `checkedExamples` over `cleanModuleExamples`), but nothing compares it with `std/time/time.ista` (the std writes `struct Duration { value: Int }`, which agrees today) |

Untested boundaries:
- **Duration arithmetic.** Rejected forms: `n * d` (Int on the left), `d * 1.5`, `t + t`, `t - t`, `d - d`, `t - d` (the spec grants none of them). `d + d` with mixed signs. `d * 0`.
- **Time text.** `String(Time{value: 8_640_000_000_000_001})` panics "has no ISO 8601 text" (`time.ista:49`), untested. JSON of such a Time.
- **Zone.** As a map key and in a `Set`. Link and alias ids (`Asia/Calcutta`, `Etc/UTC`, `GMT`, `US/Pacific`). Mixed case on multi-part ids (`AMERICA/ARGENTINA/BUENOS_AIRES`). Empty string. `"Z"`.
- **DateTime text.** `DateTime.parse` of `2026-10-25` (date only), `2026-10-25 13:00:00`, lowercase `t`, `+01:00`, `[Europe/Berlin]`, `24:00:00`, `23:59:60`, years outside 0000–9999 (`+010000-…`), a negative year. A DateTime JSON round trip (only the schema test).
- **DateTime operations.** `weekday` for the other five days, for years before 1970 and negative years. `addDays` with negative n, 0, across Feb 29 and across a year. `weekday`/`addDays`/`inZone` on a struct-built invalid DateTime (`month: 13`, `hour: 25`, `millisecond: 1000`, `day: 0`), which should panic like `Time.of`.
- **inZone and format.** Negative offsets (America/*), sub-hour offsets (Asia/Kolkata +05:30, Asia/Kathmandu +05:45), `format(utc())` (`+00:00` or `Z`?), an instant exactly at a transition, pre-1900 LMT offsets.
- **Time.of.** In a zone whose gap is not 1 h (Australia/Lord_Howe 30 min). On a southern-hemisphere DST.

## math

| # | Rule | Status | Evidence |
|---|---|---|---|
| M1 | `div(a, b)`, `floorDiv(a, b)` and `mod(a, b)` on integers (§10.2) | covered | `math.test.ista` "pairs quotients and remainders for both signs" (4 sign combos, exact, \|a\|<\|b\|; checks `a == q*b + r` for both pairs; `%=` compound) |
| M2 | (§10.2) zero divisor panics | covered | "rejects a zero divisor in all four operations" |
| M3 | `abs(x)` of an `Int` or a `Float` | covered | "abs of ints and floats" (incl. 10^23) |
| M4 | `floor`, `ceil`, `round` of a `Float` "keep its type, so `Int(math.floor(x))`…" | covered | "keeps the type, so NaN and the infinities stay" (`Int(math.floor(-2.5)) == -3`); "floor and ceil are its Floor and Ceiling" |
| M5 | `round(x, mode = Rounding.HalfAwayFromZero)` default | covered | "rounds half away from zero when no mode is given" |
| M6 | round in each mode | covered | "rounds halves and the rest in every mode" (table); `std/math/math-oracle.test.ts` "rounds every finite double as decimal.js rounds its text, keeping its sign" (fast-check doubles, halves, tenths × 6 modes); "keeps NaN and the infinities, and a zero its sign, in every mode" |
| M7 | `sqrt(x)` of an `Int` or a `Float`, "a `Float`" | covered | "sqrt of ints and floats, NaN for a negative number" (`sqrt(16) == 4.0`) |
| M8 | "NaN for a negative number as IEEE 754 gives" | covered | same (`-1.0`, `-4`) |
| M9 | `min`, `max`, `clamp` "of any `Comparable` type" | covered | "order ints, floats, strings and times"; `decimal.test.ista` "is Comparable, so math orders it" |
| M10 | "each giving the first of equal arguments" (min/max) | covered | "give the first of equal arguments" (±0.0 via `1.0 / r`) |
| M11 | `clamp(self, low, high)` | covered | "clamp keeps a value inside its bounds" (below, inside, above, low == high, Float) |
| M12 | clamp "giving the first of equal arguments" | **missing** | Never tested for clamp, e.g. `(-0.0).clamp(0.0, 1.0)` or `0.0.clamp(-0.0, 1.0)` (spec issue 12) |
| M13 | "`clamp` panicking when `low > high`" | covered | "clamp panics when its low bound is above its high bound" |
| M14 | `Rounding`, "the rounding modes `math` and `decimal` share", six variants | covered | Both suites import `Rounding` from `/std/math` and table every mode |
| M15 | `HalfEven` "(a tie goes to the even neighbour)" | covered | Tables plus the oracle |
| M16 | "Numeric receivers find methods such as `x.abs()` and `x.round()` in their home (§13.1)" | thin | `src/cli/commands/home-modules.test.ts` (`(7).abs()`, `(3).abs()` without import); `src/compiler/checker/home-modules.test.ts:21` (`sqrt(4)`). `x.round()` without an import isn't tested. `math.test.ista` "each function is also a method once imported by name" imports by name, so it doesn't show home lookup |
| M17 | "The quotient and modulo functions take two ordinary parameters named `a` and `b`" | thin | Only `div(a: a, b: b)` (`math.test.ista:40`). `floorDiv(a:, b:)` and `mod(a:, b:)` aren't named-called, and nothing rejects a misspelt name |
| M18 | "Powers are the `**` operator", so math has no power function | **missing** | No test that `math.pow` / `math.power` fails to resolve |

Untested boundaries:
- abs: `abs(-0.0)` (expect `0.0`, positive), `abs(NaN)`, `abs(-inf)`.
- sqrt: `sqrt(-0.0)` (IEEE gives `-0.0`), `sqrt(inf)`, `sqrt(10 ** 400)` (an Int beyond the double range: Infinity or panic?), `sqrt(2**53 + 1)` (Int → Float rounding first).
- round: `round(0.49999999999999994)` (JS's classic `Math.round` bug: must give 0.0), `round(-0.5)` → `-1.0` (covered), `round(4503599627370495.5)`.
- min/max/clamp with NaN (spec silent).
- floorDiv/mod with Ints beyond 2^53 and 2^64.
- Rejected: `math.floor(3)` (an Int; spec says "of a `Float`"), `math.round(1, …)`, `math.div(1.0, 2.0)`.

## decimal

| # | Rule | Status | Evidence |
|---|---|---|---|
| D1 | "an exact decimal number of any size" | covered | `decimal.test.ista` parse table (39-digit value); `std/decimal/decimal-oracle.test.ts` (20+20 digit operands vs decimal.js at precision 1e9) |
| D2 | "`Decimal(i)` converts an `Int`" | covered | "converts from and to ints and floats" (5, −10^20). Rejecting `Decimal(f)`: `conf/03-literals-and-values/04-numbers/invalid-decimal-floats.ista` (5001) |
| D3 | `Decimal.parse(s)` "reads an optional `-`, digits and an optional fraction… and nothing else" | covered | "parse reads digits and a fraction…" (leading zeros, `-0`, `-0.000`); "parse refuses anything else" (`""`, `1e5`, `+1`, `.5`, `5.`, `1,5`, `NaN`, `Infinity`, `0x10`, spaces, `--1`, exact message) |
| D4 | "A value has one form, so `==` and map keys compare numbers" | covered | "== and map keys compare numbers" (`1.50 == 1.5`, `3/2`, `0.1+0.2`, map get by `1.00`) |
| D5 | `toString` "no exponent, no trailing zeros after the point and no `-0` (`-12.5`)" | covered | Parse table; oracle `written()` (zero → `"0"`) over every operation |
| D6 | `toFixed(places, mode = HalfAwayFromZero)` "exactly `places` digits" | covered | "toFixed writes exactly its places, rounding half away from zero unless told otherwise"; "toFixed writes no -0"; oracle `toFixed` × 6 modes × places 0..8 |
| D7 | "crosses as JSON as text (§17.4)" | covered | "crosses as JSON as its text" (refuses JSON number `0.1` and `"1e3"`); `conf/17-programs-and-the-host/04-values-at-the-boundary/decimal-outcome.ista` |
| D8 | "Every function of two numbers takes a `Decimal` or an `Int` on either side" | covered | "+, - and * are exact, with an int on either side"; `divide(d, 8)`, `divide(-1, d)`; `div(d, 2)`; `-7 % d`; "compares with an int on either side" |
| D9 | "never a `Float`" | thin | `invalid-decimal-floats.ista` covers `price + f` (5016), `Decimal(f)` (5001), `price < f` (5016). Not covered: `*`, `/`, `-`, `%`, `divide(d, f, 2)`, `div`/`floorDiv`/`mod` with a Float, `d ** 1.5`, `d.round(1.0)` |
| D10 | "`==` is built in and compares two values of one type, so `d == Decimal(1)`" | **missing** | No test that `d == 1` (or `d == 1.0`) is refused, or accepted through literal guidance (spec issue 1) |
| D11 | "`+`, `-` and `*` are exact" | covered | Unit test plus oracle |
| D12 | "`/` rounds half to even to 34 significant digits, as… decimal128" | covered | "/ rounds half to even to 34 significant digits" (tie at digit 35, 1/3, 2/3); oracle `quotient` (precision 34, HALF_EVEN) |
| D13 | "`divide(a, b, places, mode = HalfAwayFromZero)` rounds to `places`" | covered | "divide rounds the exact quotient to places in every mode" (table plus default); oracle "rounds ties with a negative divisor in every mode", "divides to places as a deep long division rounded once does" |
| D14 | "`div`, `floorDiv`, `mod` and `%` return `Decimal` and follow the integer… rules (§10.2)" | covered | "floorDiv pairs with mod and div pairs with % for both divisor signs" (checks both identities); oracle (`mod` floor, `%` truncated, `divToInt`) |
| D15 | "a division by zero panics" | covered | "every division by zero panics" (`/`, `div`, `mod`, `floorDiv`, `%`, `divide`); `0 ** -1` |
| D16 | "`Int(d)` truncates toward zero" | covered | `Int(-2.7) == -2`, `Int(2.7)`, 20-digit value |
| D17 | "`Float(d)` is the nearest float" | thin | Only `0.1` and `-2.5`. No property against `Number(text)` over long digit strings |
| D18 | "`abs`, `floor`, `ceil` and `round(places = 0, mode = HalfAwayFromZero)` give a `Decimal`" | covered | "floor, ceil and abs"; "round goes to places in every mode"; "round goes to a whole number, half away from zero, when given nothing"; oracle `round` |
| D19 | "`d ** n` is exact for an `Int` exponent of at least 0" | covered | "is exact for an exponent of at least 0, and divides as / does below it"; oracle exponents 0..6 |
| D20 | "and divides as `/` does for a negative one" | covered | Same (`3 ** -1` → 34 digits); oracle −4..−1 as `1 / a^n` |
| D21 | "so a `Decimal` is `Powerable<Int>`" | **missing** | `std/prelude/prelude.test.ista:278` `cubed<T: Powerable<Int>>` is called only with Int and Float, never with Decimal |
| D22 | "A negative `places` panics" | thin | "a negative count of places panics" covers `round(-1)` and `toFixed(-2)`. `decimal.divide(a, b, -1)` isn't covered (`decimal.ista` checks the zero divisor before `places`) |

Untested boundaries:
- **Parse inputs.** `"-"`, `"-.5"`, `"1.2.3"`, `"1_000"`, Unicode digits (`"١٢"`, fullwidth `"１"`), a trailing newline, a ~10^6-digit text (linearity: `linearity.sweep.test.ts` covers `decimalText` only).
- **Float(d).** Beyond ±1.8e308 (Infinity or panic?), below the subnormal range (→ 0.0 or −0.0?), and a 17-plus digit tie.
- **Int operands.** `floorDiv(Int, Decimal)` and `mod(Int, Decimal)` aren't covered (`div(Int, d)` is by oracle only through `d`/`d`).
- **Powers.** `Decimal(0) ** 0` (expect `1`); a negative base to a negative odd power.
- **Panic order.** Both a negative `places` and a zero divisor in one `divide` call.
- **Capacity panics.** "more digits than a Decimal can hold" is tested but isn't in the spec (issue 14).

## strings

| # | Rule | Status | Evidence |
|---|---|---|---|
| S1 | "with JavaScript's names and counting code points as `s[i]` does" | covered | Every group of `strings.test.ista` uses "😀" (file header says so); `conf/19-standard-library/03-built-in-types/strings.ista` |
| S2 | "`in` calls its `includes`, §10.2" | covered | "includes, startsWith and endsWith" (`"😀" in "a😀b"`, `not in`, `contains` alias) |
| S3 | `indexOf(search, from = 0)` "(`-1` when absent)" | covered | "indexOf gives the first position from `from`, or -1" (from past 😀, `from` −5 clamps, empty search at 9 → 3) |
| S4 | `lastIndexOf` | covered | "lastIndexOf gives the last position, or -1" (😀) |
| S5 | `startsWith` | covered | Same group |
| S6 | `endsWith` | covered | Same group |
| S7 | `slice(start = 0, end = none)` | covered | `src/compiler/checker/rules/annotations/warn.test.ts` "executes the compatibility calls that report a source warning" (runs: `(1,3)`, `(2)`, `(-2)`, end 99, start > end, none) |
| S8 | "(warns to use a range subscript, §19.3)" | covered | Same test (9 × code 5915) |
| S9 | `split(separator)` | covered | "split cuts around each separator" (empty pieces, no hit, empty input) |
| S10 | "(an empty one splits into code points)" | covered | "split by an empty separator gives the code points" (`"a😀b"`, `""` → `[]`) |
| S11 | `trim`, `trimStart`, `trimEnd` | thin | "trim, trimStart and trimEnd": ASCII spaces and `\n` only. Which whitespace counts isn't in the spec (issue 19) |
| S12 | `padStart(length, fill = " ")` | covered | "padStart and padEnd fill to a length, cutting the fill to fit" (default, `"0"`, shorter target, empty fill) |
| S13 | `padEnd` | thin | One case with an explicit fill (`"😀x"`). Default fill untested |
| S14 | `repeat(n)` | covered | "repeat" (😀a × 3, × 0) |
| S15 | "(panics on a negative `n`)" | covered | "repeat panics on a negative count" (exact message) |
| S16 | `replace(search, replacement)` "match plain text" | covered | "replace and replaceAll match plain text, writing a `$` as it is"; "an empty search matches before every code point and at the end" |
| S17 | `replaceAll` | covered | Same two tests |
| S18 | `toUpperCase` / `toLowerCase` "by Unicode's default case mapping and never a locale" | thin | "toUpperCase and toLowerCase map case by Unicode's default": two inputs (`ß` → `SS`, `İ` → `i̇`) |
| S19 | `template.format(...values)`: "`{}` takes the next one" | covered | "{} takes the next value and {n} value n" |
| S20 | "`{n}` value `n`" | covered | Same (`{1} before {0}, then {}`) |
| S21 | "`{{` and `}}` write a brace" | covered | "{{ and }} write a brace" |
| S22 | "a placeholder without a value… panics" | covered | "a placeholder without a value panics" (exact message) |
| S23 | "a stray brace panics" | covered | "a stray brace panics" (`}`, `{name}`) |
| S24 | "its values `String`s" | **missing** | No rejected case: `strings.format("{}", 1)` should be a compile error |
| S25 | `s.graphemes()` "for user-perceived characters" | thin | "graphemes splits into user-perceived characters": one combining mark plus one skin-tone emoji, and `""` |
| S26 | `s.utf16Length()` | covered | "utf16Length counts what JavaScript counts" |
| S27 | "These calls find `strings` through the receiver (§13.1)" | covered | `src/compiler/checker/home-modules.test.ts:21` (`" x ".trim()` without import); `src/cli/commands/home-modules.test.ts` (`t.trim()`) |

Untested boundaries:
- **lastIndexOf, startsWith, endsWith.** `lastIndexOf(s, "")` → `s.length()` (`strings.ista:15`); overlapping `lastIndexOf("aaa", "aa")` → 1. `startsWith(s, "")` and `endsWith(s, "")` → true. A suffix longer than the string (the `start < 0` path).
- **indexOf `from`.** Past the end with a non-empty search; `from` exactly at length.
- **split, replaceAll.** `split("aaa", "aa")` → `["", "a"]`; a separator longer than the string; `replaceAll("aaa", "aa", "b")` → `"ba"`.
- **padStart, padEnd.** A negative `length`; `padEnd` with the default fill; a fill whose last code point is cut.
- **trim.** Of U+00A0, U+FEFF, U+2028, U+3000, U+180E (not whitespace since Unicode 6.3), `\r\n`; an all-whitespace string.
- **Case mapping.** Final sigma (`"ΑΣ".toLowerCase()` → `"ας"` under default full mapping); `"ı".toUpperCase()` → `"I"`; `"ǅ"`; `"ﬃ".toUpperCase()` → `"FFI"`; `"ΐ".toUpperCase()` (3 code points). Locale independence on a host whose locale is `tr`.
- **format.** `{5}` past the values (message names placeholder 5?); a lone `{` at the end; `{ 0 }`, `{01}`, `{-1}`; how `{}` counts after `{n}` (tested as independent, spec silent); zero values with `"{{}}"`.
- **graphemes.** Flags (🇮🇷), ZWJ family (👨‍👩‍👧), Hangul syllables, CRLF as one cluster, Indic conjuncts (UAX #29 GB9c).

## regex

| # | Rule | Status | Evidence |
|---|---|---|---|
| R1 | "The slash literal (§3.1) constructs a compile-time checked `Regex`" | covered | `src/compiler/program/program.test.ts` "validates regex syntax against this program…" (3002 on `/a(/`); `src/compiler/checker/constructs/desugaring/regex.test.ts` "constructs a persistent regex constant…"; `src/compiler/scanner/regex.test.ts` (flags). In `conf/`, code 3002 is listed uncovered for p3g (`conf/uncovered-codes.ts:200`) |
| R2 | "RE2's linear-time engine" | covered | "a pattern that backtracks exponentially elsewhere runs in linear time" (`(a+)+$` and `(a\|aa)*c` over 100k chars) |
| R3 | "and syntax" | thin | No differential test against RE2's accept/refuse set. `std/regex/split.test.ts` uses re2js only as the engine for split |
| R4 | "flags inline (`(?i)`, `(?m)`, `(?s)`)" | covered | "flags are written inline" (each on and off) |
| R5a | "named groups `(?P<name>…)`" | covered | `date()` pattern in "find gives the first match…", "findAll…", "a replacement expands groups…" |
| R5b | "or `(?<name>…)`" | **missing** | No test uses the `(?<name>…)` form |
| R6 | "no backreferences or lookaround" | covered | "backreferences and lookaround are refused" (`\1`, `(?=`, `(?<=`). `(?!`, `(?<!` and `\k<name>` aren't tested |
| R7 | "`Regex{pattern}` is a plain struct… `Regex{"\\d+"}`… panics where it is used if the pattern is invalid" | covered | "an invalid pattern built with the constructor panics where it is used" (exact message) |
| R8 | "`Regex.parse(text) -> Result<Regex>` checks a pattern from outside" | covered | "Regex.parse checks a pattern" (ok and the `(` message) |
| R9 | "`Stringable` and `Parsable` as its pattern" | covered | "a regex is its pattern's text, in JSON too" (`String(Regex{"a+"})`) |
| R10 | "crosses as JSON as text (§17.4)" | covered | Same test (stringify, parse Ok, parse Err on `"("`) |
| R11 | `test(s)` "(a match anywhere)" | covered | "test matches anywhere" |
| R12 | `find(s) -> Match?` | covered | "find gives the first match…", "find gives none when nothing matches" |
| R13 | `findAll(s) -> Array<Match>` | covered | "findAll gives every match, in order" (😀 index, optional group, no match) |
| R14 | `replace(s, replacement)` and `replaceAll` | covered | "replace replaces the first match, replaceAll every one" |
| R15 | "expand `$1`, `$<name>`, `$&` and `$$` as JavaScript does" | covered | "a replacement expands groups as JavaScript's does" (one sample each) |
| R16 | `split(s)` | covered | "split cuts around each match, keeping empty pieces"; "an empty match splits between code points, never at the ends"; `split.test.ts` property: equals JS `s.split(new RegExp(p, 'u'))` for 7 capture-free patterns |
| R17 | `escape(s)` "the pattern matching `s` literally" | thin | "escape gives the pattern matching a text literally": only `"a.b*"` |
| R18 | `Match`: "the `text` matched, the `index`… in code points" | covered | find/findAll with 😀 before the match |
| R19 | "`captures: Array<String?>` (group `n` is `captures[n - 1]`, `none` when it took no part)" | covered | find test (`["2026","10",none,none]`) |
| R20 | "`named: Map<String, String>`, the named groups that took part" | covered | find test (no `day` key); findAll `named.get("day")` |

Untested boundaries:
- **findAll and replaceAll with empty matches.** `Regex{"x*"}.findAll("a😀")` (indexes 0, 1, 2, advancing by a code point and never splitting 😀); `Regex{""}.replaceAll("a😀", "-")`.
- **Replacement edge cases.** `$0`; `$10` with 1 group (JS reads `$1` then `0`); `$<missing>`; a trailing `$`; ``$` `` and `$'` (JS expands them, but the spec lists only four forms, issue 9); `$1` for a group that took no part (→ `""`).
- **Case folding.** `(?i)` on non-ASCII (`(?i)straße` vs `STRASSE`: RE2 has simple folding only).
- **Classes.** `\d` and `\w` are ASCII-only in RE2 (`\d` on `"١"` → false), `\b` ASCII. `.` vs a 😀 (one code point) and `(?s)` across `\r\n`.
- **Anchors.** `^`/`$` without `(?m)` on a text ending in `\n` (RE2's `$` doesn't match before a final `\n`, JS's doesn't either: pin it).
- **escape.** Every metachar `\.+*?()|[]{}^$`, `-`, `#`, whitespace and 😀. Property: `Regex{escape(s)}.find(s)` is `Match{text: s, index: 0}` for every s.
- **Group names.** Duplicate names (RE2 refuses); a name with a non-ASCII letter.
- **Equality.** `Regex.parse(p) == Regex{p}`; `Regex` as a map key.

## crypto

| # | Rule | Status | Evidence |
|---|---|---|---|
| C1 | `hash(algorithm, data, encoding = Encoding.Hex)` | covered | "matches FIPS 180's digests of abc" (all four); "of nothing" (Sha256 only); "writes the digest in the encoding asked for" |
| C2 | `Hash`: `Sha1`, `Sha256`, `Sha384`, `Sha512` | covered | Same |
| C3 | `hmac(algorithm, key, data, encoding = Encoding.Hex)` | covered | "hmac matches RFC 2202's and RFC 4231's second case" (all four, Hex default). A non-default encoding isn't tested |
| C4 | `timingSafeEqual(a, b)` "takes the same time whatever two strings of one length hold" | thin | Only the result is tested ("timingSafeEqual tells equal strings apart…"). Constant time is unasserted (inspect `equalInConstantTime` in `natives.ts`, or a cost/fuel check) |
| C5 | "and is `false` for strings of different lengths" | covered | Same test (`"secret"` vs `"secrets"`) |
| C6 | `encode(text, encoding)` | covered | "encode RFC 4648's examples" (Base64 × 7, Hex, Base64Url) |
| C7 | `Encoding`: `Hex`, `Base64`, `Base64Url`, "unpadded" | covered | Base64Url `"Zg"` (no padding) and the hash digest with `-` and `_` |
| C8 | `decode(text, encoding) -> Result<String>` | thin | Base64 round trips; hex in both cases. **No successful Base64Url decode** (`decode("Zg", Base64Url)` → `Ok("f")`), and the error `code` (`"decode"`) is never checked |
| C9 | "text goes in as its UTF-8, a key included" | thin | Data: "hashes text as its UTF-8" (`é`). The key: only ASCII (`Jefe`) |
| C10 | "digests come out as text" | covered | Every hash and hmac test |
| C11 | "`decode` fails on text that isn't the encoding's canonical form" | covered | "decode fails on text that isn't canonical, or whose bytes aren't UTF-8" (`Zg=`, `Zh==` with non-zero pad bits, `!`, padded Base64Url, odd hex) |
| C12 | "or whose bytes aren't UTF-8" | covered | Same (`"ff"`) |

Untested boundaries:
- **hmac.** A key longer than the block size (64 B for SHA-1/256, 128 B for 384/512: hashed first); an empty key; a non-ASCII key; `Encoding.Base64` output.
- **Hashes.** Sha1, Sha384 and Sha512 of `""`; a multi-block message (FIPS 448-bit and 896-bit messages).
- **Base64 alphabets.** Base64 decode of `-`/`_` (refuse) and Base64Url decode of `+`/`/` (refuse).
- **Base64 shape.** Whitespace or newline inside Base64; a 1-char remainder (`"Z"`).
- **Malformed UTF-8.** Overlong (`c0 80`), surrogate (`ed a0 80`), truncated (`e2 82`); a BOM (`efbbbf` decodes to `"﻿"`, which `natives.ts` keeps via `ignoreBOM: true`).
- **timingSafeEqual.** `("", "")` → true; `("é", "e")` (same code-point length, different UTF-8 length, issue 8).

## random

| # | Rule | Status | Evidence |
|---|---|---|---|
| Rd1 | `integer(range)` "over the ints a range with both ends reaches, its step included" | covered | "integer draws every value of its range, and only those" (`1..=6`, 200 draws); "integer draws only the values a stepped range reaches, either way" (`0..20 by 5`, `10..0 by -10`); "integer of a one-value range gives that value"; "integer draws beyond 64 bits" |
| Rd2 | "uniform", and `fraction()` "uniform from 0 up to 1" | thin | Only reachability and bounds: `std/random/natives.test.ts` "stays from 0 up to its bound…" (fast-check to 2^600), "reaches every value of a small bound". No distribution check (chi-square) |
| Rd3 | "which panics on an empty… one" | covered | "integer panics on an empty or an open range" (`3..3`, exact message) |
| Rd4 | "or open one" | covered | Same (`3..`) |
| Rd5 | `fraction()`, "a float… from 0 up to 1, written over `integer`" | covered | "fraction lies from 0 up to 1"; "a mocked integer fixes fraction too" |
| Rd6 | `uuid()`, "a version 4 UUID (RFC 9562) in lowercase" | thin | "uuid is a version 4 UUID in lowercase, different each time" checks length, dashes, version `4` and variant `[89ab]`. Every character being in `[0-9a-f-]` (i.e. lowercase) isn't checked |
| Rd7 | "draws come from a secret seed and a count kept in the snapshot, so a segment that runs again draws the same values (§14)" | covered | "a segment that runs again draws the same values" (`spawnCrashingEveryAwait`) |
| Rd8 | "unpredictable enough to serve as tokens" | thin | Only that siblings and parent and child differ. Not that two top-level instances or two deployments get different seeds, or where the seed comes from (`runtime/random-draws.ts`) |
| Rd9 | "A spawned instance's seed is drawn from its parent's (§17.1)" | covered | "a spawned instance draws from a seed of its own, the same one when its parent's segment runs again" |

Untested boundaries:
- **Empty ranges.** `integer(5..0)` (empty without a step); `integer(0..0 by 5)`; `integer(3..=2)`.
- **Open ranges.** `integer(..5)` (open start); `integer(..)`.
- **One-value ranges.** `integer(3..=3)`; `integer(0..10 by 20)` (one value, 0).
- **Draw count.** `fraction()` never gives 1.0, and gives exactly 0.0 when integer → 0 (covered). Draws within one segment differ from each other (not asserted beyond uuid).
- **Live code.** `random` called in `live` code (spec issue 17).

## Peer-suite ideas (only what has an Istalang analogue)

**strings: tc39 test262 `test/built-ins/String/prototype/*`.** Port each case's assertion, re-read for code points where test262 counts UTF-16. Skip ToString/ToInteger coercion, `this` checks, Symbol.replace/split delegation and regex arguments.
- `indexOf/position-tointeger*.js`, `indexOf/searchstring-tostring.js`: `from` clamping (negative, past the end) and an empty search at the end.
- `lastIndexOf/*`: last match, an empty search giving the length. Skip `fromIndex`, which Istalang lacks.
- `startsWith/*`, `endsWith/*`: empty prefix and suffix, longer-than-string. Skip `position`.
- `split/separator-empty-string*.js`, `split/this-value-empty-string*.js`: `"".split("")` → `[]` and `"".split(",")` → `[""]`. Skip `limit`.
- `trim/u180e.js`, `trim/15.5.4.20-*` (the whitespace table), `trimStart/*`, `trimEnd/*`: the whitespace set (with ES's WhiteSpace + LineTerminator as the likely intended set).
- `padStart/fill-string-empty.js`, `padStart/max-length-not-greater-than-string.js`, `padStart/fill-string-omitted.js`, plus `padEnd` twins: empty fill, short target, default fill.
- `repeat/count-less-than-zero-throws.js` (→ panic), `repeat/count-is-zero-returns-empty-string.js`, `repeat/empty-string-returns-empty.js`.
- `replace/*` with a string pattern (first only, `$` not special for plain text in Istalang, unlike JS), `replaceAll/searchValue-empty-string.js`, `replaceAll/searchValue-replacer-…` (plain-string forms only).
- `toUpperCase/special_casing*.js`, `toLowerCase/special_casing_conditional.js` (Final_Sigma), `toLowerCase/Final_Sigma_U180E.js`: default full case mapping. Also Unicode's own `SpecialCasing.txt` (unconditional entries) as a table.
- `slice/*`: negative and out-of-range indexes, in code points.

**graphemes: Unicode `GraphemeBreakTest.txt`** (UAX #29 conformance file, ~1,000 lines `÷ 0020 × 0308 ÷`). Port it as a table-driven `.test.ista` or a TS property over the native.

**regex: RE2 and Go `regexp`.**
- `re2/testing/search_test.cc` (the `simple_tests` table: regexp, text, expected match) and `re2/testing/parse_test.cc` (accepted syntax and the refusals: `\1`, `(?=`, `(?!`, `(?<=`, `(?<!`, `\C`, duplicate names).
- Go `src/regexp/testdata/re2-search.txt`: an exhaustive generated table with submatch spans, so it pins captures and the `index` mapping from byte to code point, after conversion.
- Go `src/regexp/all_test.go`: `TestReplaceAll` (empty matches, `x*` on `abc`), `TestQuoteMeta` (→ `escape` property), `TestSplit` (empty matches between characters), `TestFindAll` (empty-match advance).
- Skip Go's `basic.dat`/`nullsubexpr.dat`, which are POSIX leftmost-longest.
- test262 `built-ins/String/prototype/replace/` GetSubstitution cases (`$<`, `$0`, `$10` two-digit fallback, `` $` `` / `$'`): pins "as JavaScript does" (issue 9).
- test262 `built-ins/RegExp/named-groups/*` for `(?<name>…)` (syntax only; RE2 lacks `\k<name>`).

**time: Date, Temporal, IANA.**
- test262 `built-ins/Date/prototype/toJSON/*` and `toISOString/*` (six-digit years, ±8.64e15 limits, `RangeError` → Istalang panic), `built-ins/Date/parse/*` (formats `Time.parse` should accept or refuse).
- test262 `built-ins/Temporal/Duration/from/argument-string-*` (comma decimal separator, fractional units, sign, refused forms; note Temporal accepts calendar units, issue 3) and `Duration/prototype/toString/*` (balancing; Istalang writes hours at most).
- `built-ins/Temporal/PlainDateTime/from/argument-string-*`: pins which DateTime texts parse. Temporal rejects `Z` and accepts offsets and annotations, so this is where issue 2 shows.
- `PlainDateTime/prototype/add/*` (days across DST and month ends, for `addDays`) and `PlainDate/prototype/dayOfWeek/*` (`weekday`).
- `built-ins/Temporal/ZonedDateTime/from/disambiguation-*` and `PlainDateTime/prototype/toZonedDateTime/disambiguation-compatible*` (`Time.of`: earlier on repeat, forward on gap).
- `intl402/Temporal/TimeZone/*` and `intl402/DateTimeFormat/timezone-case-insensitive.js` (`Zone.parse` any case, link canonicalization, issue 4).
- IANA tzdata's `ziguard`/`zdump` outputs as fixtures for offsets at transitions (Lord_Howe 30-min DST, Kathmandu +05:45). Skip non-ISO calendars, nanoseconds and Temporal object identity.

**decimal: CPython `Lib/test/decimaltestdata/*.decTest`** (Cowlishaw's General Decimal Arithmetic suite).
- `add.decTest`, `subtract.decTest`, `multiply.decTest` (exactness, sign of zero → no `-0`), `divide.decTest` with `precision: 34 rounding: half_even` (`/`), `divideint.decTest` (`div`), `remainder.decTest` (`%`: sign of dividend), `quantize.decTest` and `rounding.decTest` (`round`/`toFixed`/`divide` in each mode), `power.decTest` (integer exponents only), `tointegral.decTest` (`floor`/`ceil`), `compare.decTest`, `abs.decTest`, `minus.decTest`.
- The `dq*.decTest` (decQuad, 34 digits) set matches `/` exactly.
- Skip every case with exponents in input or output, NaN, sNaN, Infinity, subnormals, clamp and condition flags.
- `toSci`/`toEng` don't apply, but `base.decTest`'s plain-number rows do (for `parse`, accepting the digit-only subset).

**math.**
- test262 `built-ins/Math/round/S15.8.2.15_A7.js` (0.49999999999999994, 2^52 ± 0.5; JS rounds half up toward +∞, so only the non-tie cases transfer), `Math/floor/*`, `Math/ceil/*` (−0 and ±∞), `Math/sqrt/*` (−0, NaN, ∞), `Math/abs/*` (−0).
- Go `src/math/all_test.go` special-value tables (`vfsqrtSC`, `vffloorSC`, `vfroundEvenSC`) for `HalfEven` on floats.

**crypto.**
- NIST CAVP SHAVS byte-oriented `SHA*ShortMsg.rsp`/`LongMsg.rsp`, limited to messages whose bytes are valid UTF-8 (ASCII rows: the 0-length and printable ones), plus the FIPS 180-2 appendix "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq" and one-million-`a` vectors.
- RFC 4231 cases 3–7 and RFC 2202 cases 1, 3–7 use non-UTF-8 keys or data (`0xaa`, `0x0b`), so they can't be written as text. Cross-check a long ASCII key against `node:crypto` in a TS oracle test instead.
- RFC 4648 §10 test vectors are done; add §10's Base16 (hex) rows.
- Wycheproof HMAC vectors have hex keys (same limit). Skip them.

**random.** No suite ports. Add a chi-square test over `integer(1..=6)` × 6000 draws at a fixed seed (deterministic, so not flaky), and RFC 9562 §5.4 layout (charset `[0-9a-f]`, version nibble, variant bits).

## Spec silences, ambiguities and contradictions

1. **`d == 1`.** §19.2 says `==` "compares two values of one type, so `d == Decimal(1)`", which implies `d == 1` is refused. But §4.2 literal guidance lets a fresh literal take its destination's representation (`numeric-agreement.test.ts`: "Fresh fractional literals can supply Decimal operands", and `conf/.../invalid-decimal-floats.ista` header). Which wins for `==`?
   ```ista
   import Decimal from '/std/decimal'
   fn f(d: Decimal) -> Bool: d == 1      # error, or guided to Decimal(1)?
   fn g(d: Decimal) -> Bool: d == 1.5    # Float literal: guided or refused?
   ```
2. **DateTime text.** The spec says it is "`Parsable` as `2026-10-25T13:00:00`". The implementation is Temporal's `PlainDateTime.from`: it refuses `Z` (tested) but accepts an offset and a bracketed zone, which it drops (`program-interface-schemas.test.ts:121` decodes `"2026-10-25T12:00:00+01:00[Europe/Berlin]"`). It likely also accepts date-only text and a space separator. Either the spec should list the accepted forms or the parser should refuse every zone mark.
   ```ista
   DateTime.parse("2026-10-25T13:00:00Z")          # Err (tested)
   DateTime.parse("2026-10-25T13:00:00+01:00")     # Ok? drops the offset silently
   DateTime.parse("2026-10-25")                    # Ok at midnight?
   ```
3. **Duration text.** "As `Temporal.Duration` does (`PT1H30M`)". `Temporal.Duration.from("P1Y")` succeeds, but Istalang refuses years, months and weeks, and reads `P1D` as 24 h, which a Temporal *exact* duration wouldn't do relative to a zone. The refusal and the 24-hour day aren't in the spec (they are in `time.ista`'s banner).
4. **Zone "canonical id".** Does it mean the case-normalized id or the primary id of an IANA link? Temporal (and the polyfill) now keep link ids distinct, so "`==` compares zones" may say two names of one zone differ.
   ```ista
   Zone.parse("Asia/Calcutta") == Zone.parse("Asia/Kolkata")   # ?
   Zone.parse("Etc/UTC") == Ok(time.utc())                     # ?
   ```
5. **`format` → `Time.parse` round trip.** The spec says `t.format(z)` is something "which `Time.parse` reads", implying it gives `t` back. `zones.ts`'s banner says an offset is written to the minute, so before a zone's standard time (LMT, e.g. Berlin before 1893, +00:53:28) it reads back seconds apart.
   ```ista
   const old = Time{value: -3_000_000_000_000}
   Time.parse(old.format(berlin)) == Ok(old)   # false today
   ```
6. **Time beyond the JS Date range.** `Time` is `Stringable`, but `toString` panics beyond ±8.64e15 ms (`time.ista:49`), so `String(t)` and `json.stringify(t)` can panic. The spec says neither.
7. **Uppercase hex.** "`decode` fails on text that isn't the encoding's canonical form". `encode` writes lowercase hex, yet `decode("666F6F", Hex)` succeeds (tested as a feature: "decode hex in either case"). Either the spec should carve out hex case, or decoding should refuse it.
8. **`timingSafeEqual` "strings of one length".** Code points or UTF-8 bytes? The implementation compares UTF-8 bytes, so `"é"` and `"e"` (one code point each) are "different lengths" and may return early.
9. **Regex replacement "as JavaScript does".** The spec lists `$1`, `$<name>`, `$&`, `$$`. JS also expands `` $` ``, `$'`, two-digit `$10`/`$01`, and leaves `$<x>` as is when there are no named groups. Which forms expand?
   ```ista
   Regex{"b"}.replace("abc", "[$`|$']")   # JS: "a[a|c]c"
   Regex{"(a)"}.replace("a", "$10")       # JS: "a0"
   ```
10. **Regex `split` with groups.** JS splices capture groups into the result. The implementation's comment says "as JavaScript's `split` does without capture groups", and the spec is silent.
    ```ista
    Regex{"(,)"}.split("a,b")   # ["a", "b"] or ["a", ",", "b"]?
    ```
11. **Regex equality and literal flags.** "Stringable… as its pattern", and `==` is struct equality on `pattern`. The literal `/x/si` becomes the pattern `(?is)x` (sorted), so `/x/si == Regex{"(?is)x"}` but `Regex{"(?si)x"} != /x/si` (both tested). The spec never says how flags enter the pattern text (§3.1 might own it).
12. **clamp's "first of equal arguments".** For `min`/`max` the meaning is clear. For `clamp(self, low, high)`, which argument is "first" when `self == low`? Is it `self` (the receiver)?
    ```ista
    (-0.0).clamp(0.0, 1.0)   # -0.0 (self) or 0.0 (low)?
    ```
13. **NaN with `Comparable`.** `min`, `max` and `clamp` "of any `Comparable` type", and Float is Comparable. What does `math.min(NaN, 1.0)`, `math.max(1.0, NaN)` or `NaN.clamp(0.0, 1.0)` give? Does `x.clamp(NaN, 1.0)` panic (`low > high` is false)?
14. **"Of any size" vs capacity panics.** The spec says a Decimal is "of any size", but the implementation panics on "more digits than a Decimal can hold" and "longer than the runtime can hold" (tested). The spec is silent on limits; Int has the same issue in §4.
15. **`divide` panic precedence.** With both a zero divisor and a negative `places`, the implementation reports division by zero. Minor, but unstated.
16. **`Time.of` "a date that doesn't exist".** Does it cover time fields (`hour: 24`, `minute: 60`, `second: 60` leap second, `millisecond: 1000`)? Do `weekday`, `addDays` and `inZone` also panic on an invalid struct-built DateTime? The implementation panics in each native (`zones.ts` banner), but the spec states it only for `Time.of`.
17. **`random` in live code.** "The draws come from a secret seed and a count kept in the snapshot". A live run has no snapshot. Is `random` callable from live code, and is it deterministic there?
18. **Dropped JS parameters.** "String methods, with JavaScript's names", but `lastIndexOf` has no `fromIndex`, `startsWith`/`endsWith` no `position`, `split` no `limit`. The spec writes `indexOf(search, from = 0)` and leaves the others bare. Say explicitly that they take only the search.
19. **`trim`'s whitespace.** Unspecified. JS's `trim` uses WhiteSpace + LineTerminator (incl. U+FEFF, U+00A0, U+2028). Pin it, since a re-run segment must compute the same on any host, the same reason case mapping is pinned.
20. **`format`'s counter.** Does `{}` count independently of `{n}`? The tests assume it does (`"{1} before {0}, then {}"` → `{}` = value 0). The spec is silent.
21. **`d * n` only.** The spec lists `d * n` for an Int `n`. Is `n * d` refused? It is today (no `op_multiply(Int, Duration)` in `time.ista`). Decimal, by contrast, takes an Int "on either side", a double standard worth stating.
22. **`Float(d)` beyond Float's range.** "The nearest float" is undefined past ±1.8e308. The implementation is `Float.parse(d.toString())`, which may give ±Infinity or panic via `Err`.

## Duplication and misplaced tests seen on the way

- **Timer marks.** `src/compiler/proposal-8-behaviour.test.ts` "a timer is of a kind, so unmarked code makes none" and "`time.delay` in live code is a live timer" are language-level (input `.ista`, assertion codes or outcome). They belong in `conf/19-standard-library/02-standard-modules/` (or §9.2), not in a proposal behaviour test.
- **`slice` outcomes.** `src/compiler/checker/rules/annotations/warn.test.ts` "executes the compatibility calls that report a source warning" asserts `strings.slice`'s run outcomes inside a checker-annotation test. The warning half is a conformance marker (5915, §19.3); the values belong in `strings.test.ista`.
- **Primitive text forms.** `std/math/text-forms.test.ts` tests §8.4 Int/Float text forms. It sits in `math/` because `text-forms.ts` (the primitive parsers) lives there, which looks misplaced for code math doesn't own (prelude or `foundation/language`).
- **Stale header.** `std/time/time.test.ista` says "the rest of the module is the corpus's", but no corpus folder exists (`test/corpus` is gone). `docs/work/language-coverage/research/coverage-ch14-19.md` still cites `c/` = `test/corpus/` paths.
- **Division by zero, three times.** `math.test.ista` "rejects a zero divisor in all four operations" checks `-7 % 0` (the prelude's `%`, §10.2), already asserted in `std/prelude/prelude.test.ista:340`, `conf/03-literals-and-values/04-numbers/panic-remainder.ista` and `conf/12-errors-and-panics/00-errors-and-panics/run-panic.ista`.
- **Beyond 64 bits.** `random.test.ista` "integer draws beyond 64 bits" overlaps `std/random/natives.test.ts` "stays from 0 up to its bound…" (to 2^600). Acceptable (suite vs unit) but redundant.
- **Decimal compare.** `decimal.test.ista` "compares with an int on either side" overlaps the oracle's `op_compare` line. Mild.
- **Misleading title.** `math.test.ista` "each function is also a method once imported by name" imports the names, so it doesn't show the spec's home lookup (§13.1). Either retitle it or drop the import to make it test M16.
- **Incidental strings uses.** `strings.indexOf`, `padStart` and slices appear in `conf/06-functions/01-function-declarations/functions.test.ista` `builtDefaults`. That's fine, since it tests defaults.

## Counts by module

| Module | Rules | Covered | Thin | Missing |
|---|---|---|---|---|
| Intro | 5 | 3 | 2 | 0 |
| time (incl. example) | 28 | 21 | 4 | 3 |
| math | 18 | 14 | 2 | 2 |
| decimal | 22 | 17 | 3 | 2 |
| strings | 27 | 22 | 4 | 1 |
| regex | 21 | 18 | 2 | 1 |
| crypto | 12 | 9 | 3 | 0 |
| random | 9 | 6 | 3 | 0 |
| **Total** | **142** | **110** | **23** | **9** |

Missing: T6 `d + d`, T15 Zone map keys, T27 host zone data, M12 clamp's first-of-equal, M18 no power function, D10 `d == 1`, D21 Decimal `Powerable<Int>`, S24 format values must be Strings, R5b `(?<name>…)`.
