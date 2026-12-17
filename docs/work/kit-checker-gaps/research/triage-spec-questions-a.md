---
description: triage of language-coverage spec questions Qp3g-1 to Qp3i-15 against main (2026-12-17), each with today's behaviour, an assessment of its recommendation, the work it implies and grouping; read before phasing or deciding them
status: active
last_updated: 2026-12-17
---

# Triage: spec questions Qp3g-1 to Qp3i-15

Source: `docs/work/done/language-coverage/spec-questions.md`. Checked against main `f768a0405`
(the CLI in `dist/`), `decisions.md`, `tracker.md`, `git log --since=2026-12-14` and the spec. **None
is answered**: no spec edit, decision or commit since 2026-12-15 touches them. Behaviour below is
from running each example (`ista test` / `ista check`, probes under the session scratchpad).

## Qp3g-1 · §12 · Does an `Error`'s trace list the callers awaiting its function?

- **Status:** still open. Related tracker: F35 (JS backend: after an `await` a trace holds only
  the frames since resume; a full one needs a caller link on every live async call).
- **Main today (reading B):** same function, before and after `await runtime.commit()`:
  ```
  BEFORE:
  at /pkg/trace.test.failure (/pkg/trace.test:4:24)
  at /pkg/trace.test.before (/pkg/trace.test:7:3)
  at /pkg/trace.test.caller (/pkg/trace.test:14:19)
  at /pkg/trace.test.suite.lambda@20:13 (/pkg/trace.test:20:43)
  at /std/testing._run (/std/testing:68:11)
  AFTER:
  at /pkg/trace.test.failure (/pkg/trace.test:4:24)
  at /pkg/trace.test.built (/pkg/trace.test:11:3)
  ```
  The panic of the test's `assert` after its own `await` shows the same loss (`assert`,
  `suite.lambda`, no `_run`). `traces.test.ista` pins only `failure`, `asyncTraced` for the async case.
- **Question:** after a wait, does a trace include the suspended callers awaiting the function?
  A = full await chain; B = frames running since the segment resumed. File recommends A.
- **Assessment: agree, A.** Peers: V8/Node print `at async caller` frames for an `await` chain at no
  cost; .NET shows the async chain; Python's coroutines resume through the awaiting frames, so its
  tracebacks list them; Rust's poll chain keeps awaiting futures on the stack. Only Kotlin needs a
  debug mode. A trace that depends on whether an earlier wait happened is the surprise, and durable
  workflows panic mostly after waits. The spec must also say which chain when a future isn't
  awaited by a call (a `start`ed future, a `select` case): the awaiter at the time the trace is
  built, or the frames up to the first frame no one awaits.
- **Work:** spec (one sentence in §12 Traces, plus panic traces) + code: runtime (`runtime/run`,
  build trace from the awaiter chain at a resume) and codegen (F35's caller link, or emit native
  `async`/`await` so V8's async frames carry it). Size **M** (L if codegen needs a caller link on
  the hot path). Tests: tighten `test/conformance/12-errors-and-panics/00-errors-and-panics/traces.test.ista`
  async case to expect `asyncCalling` too; a panic-trace case after a wait. Ties: F35.
- **Group with:** F35; any panic/trace work (§12, §17.3 release builds).

## Qp3e-1 · §15.4 · Does a losing case's take that could complete at once consume its value?

- **Status:** still open. B651 (open, medium) names it.
- **Main today (consumed):**
  ```ista
  const won = await select:
    case full.read() as v: v
    case box.receive() as m: m * 10
  const left = select:
    case box.receive() as m: `still ${m}`
    else: "box empty"
  ```
  gives `won=1 box empty`: the losing `receive` took `5` at evaluation and it was dropped with the
  loser's holdings.
- **Question:** a `take`/`receive` evaluated as a select case finds its value ready, an earlier
  case wins; is the value consumed? Consumed (§15.1 "at once when it can") vs not consumed (§15.3
  "a receive that loses a `select` … consumes nothing"). File recommends **not consumed**.
- **Assessment: agree, strongly.** Go's `select`, Concurrent ML, kotlinx `select` (`onReceive`
  takes only for the selected clause) and Rust/tokio's cancel-safe `recv` in `select!` all leave a
  loser's channel untouched. "Consumed" loses data silently, which is what B651 shows (messages lost,
  receivers deadlock). Spec edits: §15.1 "at once" excludes a take/read evaluated as a select case
  (it only resolves its case; the value is taken for the winner); §15.4 drops "pending" from "a
  pending take is dropped without consuming". The non-blocking `select … else` needs the same rule
  (a ready take that loses to an earlier ready case keeps its value).
- **Work:** spec + code: lowering (a slot op evaluated as a select case must be created tentative,
  not completed at call time) and runtime (slot queue: a tentative take is resolved-but-uncommitted;
  the winner commits, losers withdraw). Size **M–L**. Tests: B651's
  `test/conformance/15-concurrency/03-inboxes/many-receivers.test.ista` (marked failing), plus a
  new §15.4 conformance test for the example above. Ties: B651.
- **Group with:** B651, B900 (select loser/winner release timing), Q74 (select futures stated twice
  in the flow IR): one "select semantics" phase.

## Qp3i-1 · §19.3 · Which equality `includes` and `indexOf` use

- **Status:** still open (spec `03-built-in-types.md` line 14 silent).
- **Main today:** `[nan].includes(nan)` false, `[nan].indexOf(nan)` -1, `[nan, nan].unique()` length 2.
  Impl: `includes` = `indexOf >= 0` = `findIndex(each == item)` (prelude.ista:844).
- **Question:** built-in `==` everywhere (a) vs JS's split (includes SameValueZero). File: (a).
- **Assessment: agree.** One equality for arrays, maps, `unique` and `in`. Rust, Go, Swift
  (`contains`) don't find NaN; JS and Kotlin (boxed `equals`) do; Python finds only the same object.
  No peer consensus, so internal consistency wins.
- **Work:** spec-only (one clause in §19.3) + one conformance test. **S**.
- **Group with:** Qp3i-5 (NaN map keys), Qp3i-3 (NaN in `sort`), Qp3i-7 (NaN in min/max): one
  "NaN and equality" spec paragraph.

## Qp3i-2 · §19.3 · Order and number of a method's calls of its function

- **Status:** still open; only the prelude comment (prelude.ista "in order, a search only until
  it finds one") states it.
- **Main today:** logging calls: `find` → 1,2; `findLast` → 3,2; `some` → 1 (stops): JS's order.
- **Question:** call order, count, early exit for `map`/`filter`/`find`/`findLast`/`some`/`every`/
  `reduce`/`sort`. File: JS's order, once per item, searches and some/every stop early.
- **Assessment: agree.** Every peer (JS, Kotlin, Swift, Rust iterators, Python builtins) works this
  way. Add: `reduce` left to right; `sort` calls its comparator an unspecified number of times
  in unspecified pairs (merge sort today), so only the comparison set is pinned, not the count.
- **Work:** spec-only + conformance test of call logs (one file). **S**.
- **Group with:** Qp3i-3 (sort), Qp3i-1.

## Qp3i-3 · §19.3 · `sort`'s comparator

- **Status:** still open.
- **Main today:** `[3,1,2].sort(fn(a, b): a - b)` → 1,2,3 (negative puts left first; `_merged`
  takes right only when `order(right, left) < 0`, so stable). `[NaN, 1.0, 0.0].sort()` →
  `NaN,0.0,1.0`. `sort` assigns `self = _sorted(...)` only at the end, so a panicking comparator
  leaves the receiver unchanged.
- **Question:** sign convention, non-total orders, NaN, a panicking comparator. File: negative =
  left first; unspecified order for a non-total comparator; panic leaves receiver unchanged.
- **Assessment: agree.** JS, Kotlin (`Comparator`), Java, Go (`slices.SortFunc` cmp) use the same
  sign. Non-total: JS and Go give an unspecified order, Java may throw, Rust ≥1.81 may panic;
  "unspecified permutation, every item kept, no panic" is the friendliest. "Unchanged after a panic"
  is stronger than any peer and free with value semantics; keep it. For `sort()` on Float, say NaN's
  place is unspecified (it compares level with everything).
- **Work:** spec-only + tests (sign, stability exists, panic leaves receiver). **S**.
- **Group with:** Qp3i-2, Qp3i-1/5/7 (NaN).

## Qp3i-4 · §19.1 · Are the primitives `Disposable`?

- **Status:** still open in the spec (01-prelude.md line 59 unchanged).
- **Main today:** `fn f<T: Disposable>(x: T)`, `f(1)` →
  `error 5101: Int doesn't satisfy Disposable: it needs 'dispose' as Disposable declares it.`
- **Question:** the sentence reads as if `Int` etc. are `Disposable`. File: reword so primitives
  satisfy `Stringable` and `Parsable` only.
- **Assessment: agree.** It is a misplaced clause; the implementation and §16 agree primitives hold
  nothing to dispose. No peer makes integers disposable.
- **Work:** spec-only, one sentence. **S**. No test needed (5101 already covered); optionally an
  `invalid-*.ista` conformance file under §19.1.
- **Group with:** other spec-wording-only items (Qp3i-6, Qp3i-8, Qp3i-12).

## Qp3i-5 · §19.3 · A map holding NaN keys

- **Status:** still open.
- **Main today:** two `m[NaN] = …` → `size=2`, `m == clone(m)` false, `Map.groupBy` of two NaNs →
  2 groups.
- **Question:** does each NaN set add an entry, is such a map `==` itself, how many groups. File:
  each set adds an entry; not `==` to itself; follows from `==`.
- **Assessment: agree.** Go's maps behave exactly so (NaN keys accumulate, never found). JS `Map`
  and Kotlin `HashMap` treat NaN as one key; Rust refuses `f64` keys. Istalang already chose
  built-in `==` for keys; this is its consequence. One sentence.
- **Work:** spec-only + a conformance test pinning the three facts. **S**.
- **Group with:** Qp3i-1 (NaN/equality paragraph).

## Qp3i-6 · §19.3 · An open start with a step of -1

- **Status:** still open (03-built-in-types.md line 17 unchanged).
- **Main today:** `6 in ..5 by -1` true, `4 in ..5 by -1` false; `4 in ..5` true, `6 in ..5` false.
- **Question:** which way does an open start extend with step -1. File: "extends without bound
  against its step" (what main does).
- **Assessment: agree.** It is the only reading consistent with iteration: `..5 by -1` would count
  down from +∞ to 5. Python/Kotlin/Swift have no open-start descending ranges; nothing to copy.
- **Work:** spec-only wording + a conformance line. **S**.
- **Group with:** spec-wording-only batch.

## Qp3i-7 · §19.2 `math` · `clamp`'s "first of equal arguments", and NaN

- **Status:** still open.
- **Main today:** `(-0.0).clamp(0.0, 1.0)` returns `-0.0` (self; printed `0.0`, `1.0 / it` is
  `-Infinity`); `math.min(NaN, 1.0)` = **NaN**, `math.min(1.0, NaN)` = **1.0**, `max(NaN, 1.0)` =
  NaN; `(0.5).clamp(NaN, 1.0)` = 0.5 (no panic); `NaN.clamp(0.0, 1.0)` = NaN.
  Impl (math.ista:63): `min = if other < self: other else: self`.
- **Question:** which argument is "first" for clamp; what min/max/clamp do with NaN. File: clamp
  gives `self` unless outside; NaN follows `<` (comparisons false).
- **Assessment: agree with the rule, but the file's examples are flipped.** "Comparisons with NaN are
  false" plus "first of equal arguments" gives `min(NaN, 1.0) = NaN`, `min(1.0, NaN) = 1.0` (what
  main does); the file says the opposite. Python's `min` and Swift's generic `min` behave exactly as
  main does (order-dependent); JS/Java propagate NaN; Rust's `f64::min` ignores NaN. Keeping the
  generic `Comparable` rule (one implementation in .ista) is consistent; a Float-specific
  IEEE `minimum` would be a second rule. clamp with a NaN bound: say it doesn't panic and gives `self`.
- **Work:** spec-only (with corrected examples) + std tests (`src/stdlib/math/*.test.ista`, M12).
  **S**.
- **Group with:** NaN paragraph (Qp3i-1/3/5). Side note: Float `toString` writes `-0.0` as `0.0`;
  check the spec says so (§3.1/§19.2), else a related wording item.

## Qp3i-8 · §19.2 `decimal` · `d == 1`

- **Status:** spec open; **main already implements the recommendation**.
- **Main today:** `fn eq1(d: Decimal) -> Bool: d == 1` and `d == 1.5` check clean; at run time
  `Decimal(1) == 1` true, `Decimal.parse("1.5") == 1.5` true, `1 < d` works.
- **Question:** `d == 1` refused (§19.2 "two values of one type") or the literal guided to Decimal
  (§4.2/§4.3 numeric joins). File: guided; reword §19.2.
- **Assessment: agree.** Swift (`Decimal == 1` via literal protocols) and Python (`Decimal(1) == 1`)
  accept; Kotlin/Java `BigDecimal` don't, but that's a known pain point. Refusing it while `d + 1.5`
  is accepted would be the double standard.
- **Work:** spec-only rewording of the §19.2 parenthesis + a test pinning it (D10 in
  `src/stdlib/decimal/*.test.ista` or a §19.2 conformance file). **S**.
- **Group with:** spec-wording-only batch; Qp3i-15 (operand mixing).

## Qp3i-9 · §19.2 `time` · Which texts `DateTime.parse` reads

- **Status:** still open.
- **Main today:** `+01:00` → `Ok(2026-10-25T13:00:00)` (offset dropped); `2026-10-25` →
  `Ok(2026-10-25T00:00:00)`; `…Z` → `Err(parse: '…Z' is not an ISO 8601 date and time.)`;
  `[Europe/Berlin]` → Ok (dropped); `.5` fraction → Ok. Impl: `Temporal.PlainDateTime.from`
  (`src/stdlib/time/zones.ts:125`). By contrast `Time.parse` is strict: it refuses a bracketed zone,
  a missing offset, a date alone and a seconds offset.
- **Question:** which forms does `DateTime.parse` accept. File: refuse any offset or zone; accept
  only date-time with optional fraction (so a date alone is refused too).
- **Assessment: agree.** Java `LocalDateTime.parse` and Rust chrono's `NaiveDateTime` refuse offsets
  and bare dates; Python's `fromisoformat` keeps the offset (making an aware value) rather than drop
  it; only Temporal drops silently. Dropping meaning silently is the worst option for a durable
  value. Note `src/cli/program-interface-schemas.test.ts:121` decodes
  `'2026-10-25T12:00:00+01:00[Europe/Berlin]'` as a DateTime: it must change (JSON crossing §17.4
  uses the same parse).
- **Work:** spec + code: stdlib `time` native (a shape check before Temporal in `zones.ts`), update
  the schemas test, std tests (T18). **S**.
- **Group with:** Qp3i-10, Qp3i-11 (time module batch); Qp3i-15.

## Qp3i-10 · §19.2 `time` · A zone's "canonical id" and IANA links

- **Status:** still open.
- **Main today:** `Zone.parse("Asia/Calcutta") == Zone.parse("Asia/Kolkata")` false;
  `Zone.parse("Etc/UTC") == Ok(time.utc())` false (utc's id is `UTC`); `europe/berlin` ==
  `Europe/Berlin` true; `Asia/Calcutta` parses as `Asia/Calcutta`.
- **Question:** does "canonical id" resolve IANA links. File: case only, links stay distinct "as
  Temporal keeps them".
- **Assessment: agree, with a correction.** Temporal keeps the id a link was given as, but its
  `equals` (since the 2024 canonicalization change) does resolve links for comparison, so "as
  Temporal does" is half true. Java `ZoneId` and Python `ZoneInfo` keep links distinct for
  equality. Case-only is the deterministic choice: link tables differ across hosts' ICU/tzdata,
  and a zone used as a durable map key must compare the same after a host upgrade. Replace
  "canonical id" in the spec by "its IANA id in IANA's case" so nothing suggests link resolution.
- **Work:** spec-only + std test (link and `Etc/UTC` cases). **S**.
- **Group with:** time batch.

## Qp3i-11 · §19.2 `time` · `format` and `Time.parse` before standard time

- **Status:** still open.
- **Main today:** `1890-01-01T00:00:00.000Z` formatted in Berlin →
  `1890-01-01T00:53:28.000+00:53`; `Time.parse` of it → `Ok(1890-01-01T00:00:28.000Z)`: 28 s off.
  `Time.parse` refuses a seconds offset (`+00:53:28`).
- **Question:** is `t.format(z)` → `Time.parse` exact. File: say exact wherever the offset is whole
  minutes.
- **Assessment: agree as the cheap fix; a better reading exists.** Temporal rounds sub-minute offsets
  in `toString` the same way (same quirk); Java's `OffsetDateTime` writes `+00:53:28` and round-trips.
  Writing the offset with seconds when it isn't whole minutes, and having `Time.parse` accept it,
  makes the round trip exact everywhere at small cost. RFC 3339 allows minutes only, so the
  seconds form is an extension; for pre-1900 instants that's acceptable. Either is fine; ask the
  human whether exactness or strict RFC 3339 output matters more.
- **Work:** as recommended: spec-only + one test. Alternative: spec + stdlib `time` natives
  (format and parse), **S**.
- **Group with:** time batch.

## Qp3i-12 · §19.2 `crypto` · Uppercase hex

- **Status:** spec open; main accepts either case (pinned by `crypto.test.ista` "decode hex in
  either case"; `crypto.ista:32` and `natives.ts` banner say so).
- **Main today:** `decode("666F6F", Hex)` → `Ok(foo)`; `encode("foo", Hex)` → `666f6f`. Also
  `decode("Zm8=", Base64)` → Ok and `encode("fo", Base64)` → `Zm8=`, `Base64Url` → `Zm8`.
- **Question:** canonical form means lowercase hex only? File: carve out "hex in either case".
- **Assessment: agree.** Go `hex.DecodeString`, Python `bytes.fromhex`, Node `Buffer.from(…, 'hex')`
  and Rust's `hex` crate all accept either case. Related wording: "`Base64`, or `Base64Url`,
  unpadded" reads ambiguously; say Base64 is padded, Base64Url unpadded (what main does).
- **Work:** spec-only. **S**.
- **Group with:** spec-wording-only batch.

## Qp3i-13 · §19.2 `regex` · Replacement forms and `split` with groups

- **Status:** still open.
- **Main today:** `Regex{"b"}.replace("abc", "[$`|$']")` → `a[a|c]c`; `Regex{"(a)"}.replace("a",
  "$10")` → `a0`; `Regex{"(a)"}.replace("a", "$2")` → `$2`; `Regex{"(,)"}.split("a,b")` → `a|b`
  (no groups). So main **expands JavaScript's full set** (re2js `replaceFirst`/`replaceAll`), and
  `split` excludes groups (`regex/split.ts`, "JavaScript's algorithm without capture groups").
- **Question:** only the four listed forms, or JS's whole set; does `split` include groups. File:
  only the four, anything else verbatim; `split` never includes groups.
- **Assessment: split: agree; replace: prefer the other reading.** The spec already says "as
  JavaScript does", and main does exactly JS: stating JS's full set ($`, $', two-digit `$nn` with
  JS's fallback) is spec-only, matches what JS users expect, and avoids writing our own
  replacement expander. The file's reading needs code and diverges from JS for strings like
  `$'`. For `split`: Go, Rust, Java exclude groups; JS and Python include them (with
  `undefined`/`None` for non-participating ones, which `Array<String>` can't hold): exclude.
- **Work:** spec-only (my reading) + std tests; file's reading: spec + stdlib `regex` native
  (custom expander), **S–M**.
- **Group with:** Qp3i-14 (strings batch, JS-parity wording).

## Qp3i-14 · §19.2 `strings` · `trim`'s whitespace, `format`'s counter, dropped parameters

- **Status:** still open.
- **Main today:** `"\u{A0}\u{FEFF}\u{2028}x\u{3000}\u{85}".trim()` keeps `x\u{3000}\u{85}` (JS's set:
  U+0085 is not whitespace, and trimming stops there); `"{1} {0} {}".format("a", "b")` → `b a a`
  (`{}` counts on its own). `s.startsWith("a", 1)`, `s.lastIndexOf("a", 1)`, `s.split(",", 1)` →
  `error 5004: '…' takes 2 arguments, found 3`. Note `strings.indexOf(search, from = 0)` does take
  a start (spec and strings.ista:8), and `Array.indexOf` doesn't.
- **Question:** pin trim's set; `{}` vs `{n}` counting; extra JS parameters. File: pin JS's set,
  `{}` counts on its own, other methods take only their search.
- **Assessment: agree on trim and format; partly on parameters.** Trim: pin JS's set as an explicit
  code point list (JS's WhiteSpace is "any Zs", which moves with the Unicode version; a re-run
  segment must not). Format: Rust's `format!` counts `{}` independently exactly so; Python refuses
  mixing (ValueError), which is the other option, but main and Rust agree. Parameters: `indexOf`
  takes `from` while `lastIndexOf` doesn't, a visible asymmetry for JS users; either give
  `lastIndexOf` a `from` too, or state the list. Ranges cover `startsWith(x, pos)`; `split`'s limit
  is rare. Also `Array.indexOf` lacks the `from` strings have (two shapes for one name).
- **Work:** spec-only (+ optional `lastIndexOf(search, from)` in `strings.ista`, **S**) + std tests
  (S11). **S**.
- **Group with:** Qp3i-13 (string/regex JS-parity batch).

## Qp3i-15 · §19.2 `time` · `n * d`

- **Status:** still open.
- **Main today:** `fn nd(n: Int, d: Duration) -> Duration: n * d` →
  `error 5016: '*' isn't defined for Int and Duration.`; `d * n` fine. `decimal` declares
  `op_multiply(left: Int, right: Decimal)`.
- **Question:** accept `n * d`. File: yes.
- **Assessment: agree.** Kotlin (`Int.times(Duration)`), Swift (`Int * Duration`), Rust
  (`u32 * Duration`) and Go (`Duration` is an integer) all accept both orders.
- **Work:** spec + code: one `op_multiply(left: Int, right: Duration)` in `src/stdlib/time/time.ista`,
  a std test. **S**.
- **Group with:** time batch. Related gap noticed: `time` has no subtraction at all (`t - t`,
  `t - d`, `d - d`), no `d / n` and no negation, so elapsed time between two `Time`s can't be
  computed; worth a decision in the same batch.

## Grouping

1. **select semantics (code, M–L):** Qp3e-1 + B651, B900, Q74.
2. **async traces (code, M–L):** Qp3g-1 + F35.
3. **NaN and equality paragraph (spec + tests, S):** Qp3i-1, Qp3i-5, Qp3i-3 (NaN part), Qp3i-7
   (fix flipped examples).
4. **array method contracts (spec + tests, S):** Qp3i-2, Qp3i-3.
5. **time module (spec + small code, S):** Qp3i-9, Qp3i-10, Qp3i-11, Qp3i-15 (+ missing Duration
   subtraction).
6. **strings/regex JS parity (spec, S):** Qp3i-13, Qp3i-14.
7. **spec wording only, main already right (S):** Qp3i-4, Qp3i-6, Qp3i-8, Qp3i-12.
