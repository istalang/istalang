---
description: the spec decisions kit-checker-gaps needs from the human, each with example and recommendation — read before answering or before implementing a phase that depends on one
status: active
last_updated: 2026-12-17
---
# Spec decisions

Sources: `research/triage-spec-questions-{a,b}.md`, `research/triage-tracker-b-{a,b}.md`, the
original questions in `docs/work/done/language-coverage/spec-questions.md`. "Today" is main
`f768a0405`, run. Each item stands alone. Once the human answers, each D gets a
`- **Decided (2026-…):** …` line; a phase forks only when every D it lists has one (`items.md`).

## Close without change

**Decided (2026-12-17):** every line below, as written (lead, on the human's delegation, after `research/decisions-review.md`); Qp3i-5, 10, 19 take the review's wording notes.

Main already does this; the spec only needs to say it (or already does).

- **Qp3a-1** (a lambda calling itself): already in §6.4, named lambdas: `const f: fn(Int) -> Int = fn go(k): if k <= 1: 1 else: k * go(k - 1)`. §4.4 gets a pointer to it.
- **Qp3d-1** (declared struct into an anonymous struct type): already §5.2: `fn f(q: Point) -> { y: Int, x: Int }: q` is accepted, copying; the other direction stays refused (5001).
- **Qp4d-2** (trait getter requirement written twice): `size: Int` twice, in any spelling, is 5810. §8.2 says so; the message cites §8.2, not "proposal 22".
- **Qp3f-1** (`case Never`): a pattern no value reaches is the 5422 warning, not an error. §11.3 stops pairing `Never` with the generic-alias error (5416).
- **Qp3i-1** (`includes`/`indexOf` equality): they use built-in `==`, so `[nan].includes(nan)` is `false` and `[nan, nan].unique()` keeps both.
- **Qp3i-5** (NaN map keys): follows from `==`: `m[nan] = 1; m[nan] = 2` gives `size() == 2`, and such a map isn't `==` to itself.
- **Qp3i-2** (calls of a method's function): in order, once per item; `find`/`some`/`every` stop at the answer; `findLast` from the end; `reduce` left to right.
- **Qp3i-3** (`sort`'s comparator): negative puts the left first, stable; a non-total comparator gives some order, keeping every item; a panicking one leaves the array unchanged; NaN's place in `sort()` is unspecified.
- **Qp3i-4** (primitives `Disposable`?): no; primitives are `Stringable` and `Parsable` only. `f<T: Disposable>(1)` stays 5101.
- **Qp3i-6** (`..5 by -1`): an open start extends against its step: `6 in ..5 by -1` is `true`, `4` is not.
- **Qp3i-8** (`d == 1` on a `Decimal`): the literal is read as a `Decimal`, as in `d + 1.5`; `Decimal(1) == 1` is `true`.
- **Qp3i-10** (zone ids): a zone is "its IANA id, in IANA's case", links not resolved: `Zone.parse("Asia/Calcutta") != Zone.parse("Asia/Kolkata")`, `europe/berlin` == `Europe/Berlin`.
- **Qp3i-12** (`crypto` hex): `decode` reads hex in either case (`"666F6F"` → `foo`), `encode` writes lowercase; `Base64` is padded, `Base64Url` unpadded.
- **Qp3i-14**, trim and format parts: `trim` strips JavaScript's whitespace set, listed as code points (U+0085 isn't one); in `"{1} {0} {}".format("a", "b")` the `{}` counts on its own → `b a a` (Rust's rule).
- **Qp3i-16** (`futures` edges): `all([])` → `Ok([])`, `allSettled([])` → `[]`, `any([])` → `Err([])`, `race([])` panics; `quorum`'s `Err` lists the errors seen so far, in position order; a `timeout` tie goes to the value only if it resolved before the timer.
- **Qp3i-18** (`log` in live code): written at once, stamped when made; `instance` is the live run's id.
- **Qp3i-19** (`json` numbers): `1e400` is refused, `1e-400` reads as `0`, `-0` as `0`. The message changes from "JSON can't hold Infinity" to "beyond a Float's range".
- **Qp3i-20** (ista-only modules): one sentence in §9.1: modules built on slots (`inbox`, `WeakMap`, `rpc`, `fanout`) are ista code; live code calling them is 5607.
- **Qp3i-21** (prelude fragment): §19.1 shows signatures, not `extern`s (`Slot`, `Resolver`, `result` have bodies); a test holds the fragment to `prelude.ista` so it can't drift.
- **Qp3i-22** (`random` in live code): callable; live draws aren't replayed.
- **Qp2-1** (safe `get` on `Array`): §10.2 says `at`: `xs.at(9)` → `none`, as JavaScript names it; no `get`.

## Decisions

### Select and concurrency

### D1 · Qp3e-1 · A losing `select` receive that found a value ready
- **Decided (2026-12-17):** Recommended: not consumed. (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
const won = await select:
  case full.read() as v: v          # wins
  case box.receive() as m: m * 10   # box holds 5
```
- **Today:** the loser's `receive` takes the `5` and it is dropped: lost (B651: receivers deadlock).
- **Recommended:** not consumed; a losing case takes nothing, `select … else` included. §15.1's "at once" excludes a select case.
- Alt: consumed, and §15.3 changes to say messages can vanish.
- **Breaks:** nothing written on purpose; runtime slot queue gets tentative takes (M–L).
- **Peers:** Go `select`, Concurrent ML, kotlinx `onReceive`, tokio's cancel-safe `recv`: all leave it.

### D2 · Qp4a-1 · A winning `select` case's call argument
- **Decided (2026-12-17):** Recommended: released when the call ends. (lead, on the human's delegation, after `research/decisions-review.md`)
```ista statements
const won = await select:
  case holds(new Tracked{log}) as v: v
  case slow() as v: v
# is the Tracked disposed when holds() ends, or at the block's end?
```
- **Today:** kept to the end of the block holding the `select` (B900), unlike the same call awaited.
- **Recommended:** the argument is the call's; released when the call ends. §15.4's holdings list names awaitables, not arguments.
- Alt: everything the case creates is the case's, living to block end (then the closure form is the bug).
- **Breaks:** later disposal order in programs relying on B900. **Peers:** Rust `select!` drops a future's arguments when its body ends.

### D3 · Qp3i-17 · `rpc`: what the caller gets when the handler panics
- **Decided (2026-12-17):** Recommended: the handler's panic is the instance's panic. (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
fn handler(n: Int) -> Int: panic("boom")
const r = await method.call(1)    # same instance as the handler
```
- **Today:** the instance panics (caller and handler are one instance).
- **Recommended (scouts, against the original file):** state today's: a handler's panic is its instance's (§12); a handler that can fail returns a `Result`, or uses `runtime.isolate`. Also state: a call taken then let go still runs, reply dropped; no server → waits.
- Alt (original): caller gets `Err` code `unanswered`. Rejected: it means catching panics, which §12 forbids outside `isolate`.
- **Breaks:** nothing. **Peers:** Erlang `gen_server:call` crashes the caller; Go `net/rpc` panic kills the process.

### Errors and traces

### D4 · Qp3g-1 · An error's trace after an `await`
- **Decided (2026-12-17):** the full await chain (the rule below). (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
async fn caller(): await before()
async fn before(): await runtime.commit(); failure()
```
- **Today:** after the wait the trace holds only frames since resume: `failure`, `before`, no `caller`, no test runner. Before the wait it is full.
- **Rule:** a trace after a wait lists the full await chain, panics included. A future nobody awaits (`start`) ends its chain at its own frame; a `select` waiting on a case's future continues the chain as an `await` does (amended 2026-12-18, p2h: stopping at a select needed an IR flag read only by traces). The chain is read where frames park, at trace time (design.md P2h H2), with no caller link written per async call.
- Alt (rejected): frames since resume, stated in §12. Alt (rejected): a caller link per live async call (F35), a hot-path cost.
- **Breaks:** traces after a wait list more frames: expectations on them (`traces.test.ista`'s async case) change. **Peers:** V8 `at async`, .NET, Python, Rust all show the chain.

### D5 · Qp6-1 · Taking the value out of a `Result`
- **Decided (2026-12-17):** Recommended: `!` takes a `Result`'s value too; `assertOk` goes. (human: the lead's leans)
```ista
const n = Int.parse("12")!    # today: warning 5406 "'!' does nothing", n is the Result
```
- **Today:** `!` is optionals-only; the std hand-rolls "value or panic" 4 times, `/std/testing` has `assertOk`, ch17 programs write `unwrap`.
- **Recommended:** `!` unwraps a `Result` too, panicking with its error's message, warned as `!` on an optional is. Pairs with `?`, which already works on both. `assertOk` goes.
- Alt (b): a prelude method `r.value()` (Rust `unwrap`, Swift `get()`). Alt (c): keep `assertOk` for tests only.
- **Breaks:** `!` on a `Result` changes meaning (today a no-op with a warning); `assertOk` callers move to `!`.
- **Peers:** Rust `unwrap` on both; Kotlin/Swift `!` are nullable-only.

### Std: time, strings, regex, json, NaN

### D6 · Qp3i-7 · `min`/`max`/`clamp` with NaN, and which equal argument wins
- **Decided (2026-12-17):** Recommended: state today's generic rule. (human: the lead's leans)
```ista
math.min(NaN, 1.0)   # NaN
math.min(1.0, NaN)   # 1.0
(-0.0).clamp(0.0, 1.0)   # -0.0 (self)
```
- **Today:** as above: the generic `Comparable` rule (`if other < self: other else: self`), comparisons with NaN false, first of equals wins. `0.5.clamp(NaN, 1.0)` → `0.5`, no panic.
- **Recommended (scouts):** state today's rule. The original file's examples were flipped (it said `min(NaN, 1.0)` = `1.0`); the rule it states gives main's results.
- Alt: a Float-only IEEE `minimum` propagating NaN (JS/Java): a second rule beside the generic one.
- **Breaks:** nothing. **Peers:** Python `min`, Swift generic `min` match main.

### D7 · Float `-0.0` prints as `0.0` (side finding)
- **Decided (2026-12-17):** Recommended: prints `-0.0`. (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
(-0.0).toString()   # "0.0", yet 1.0 / -0.0 is -Infinity
```
- **Today:** `0.0` (JavaScript's `String(-0)`); spec silent. `toString` → `parse` loses the sign.
- **Recommended:** print `-0.0`, so `Stringable`/`Parsable` round-trip exactly. JSON stays as Qp3i-19 (`-0` reads as `0`).
- Alt: keep `0.0` and say so in §3.1.
- **Breaks:** text of programs printing `-0.0`. **Peers:** Python, Java, Kotlin, Swift print `-0.0`; Rust/Go `-0`; only JS drops it.

### D8 · Qp3i-9 · Which texts `DateTime.parse` reads
- **Decided (2026-12-17):** Recommended: strict. (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
DateTime.parse("2026-10-25T12:00:00+01:00")   # Ok(2026-10-25T12:00:00), offset dropped
DateTime.parse("2026-10-25")                  # Ok(…T00:00:00)
```
- **Today:** Temporal's reader: drops an offset or `[Zone]` silently, accepts a date alone; refuses `Z`.
- **Recommended:** only date-time with optional fraction; any offset, zone or bare date is an `Err`. `Time.parse` is already this strict.
- Alt: keep Temporal's leniency, stated.
- **Breaks:** `program-interface-schemas.test.ts` decodes a zoned text as a DateTime; JSON input with offsets now fails. **Peers:** Java `LocalDateTime.parse`, chrono `NaiveDateTime` refuse.

### D9 · Qp3i-11 · `t.format(z)` → `Time.parse` before standard time
- **Decided (2026-12-17):** Recommended: write the seconds offset and parse it back; exact round trip. (human: the lead's leans)
```ista
t.format(berlin)   # 1890 instant → "…T00:53:28.000+00:53"; parse gives back t + 28 s
```
- **Today:** the offset `+00:53:28` is written as `+00:53`; `Time.parse` refuses seconds offsets.
- **Recommended:** write `+00:53:28` when the offset isn't whole minutes, and let `Time.parse` read it: the round trip is exact everywhere (S).
- Alt: spec says "exact where the offset is whole minutes", output stays strict RFC 3339.
- **Breaks:** pre-1900 zoned text gains seconds. **Peers:** Java `OffsetDateTime` writes seconds; Temporal rounds as main does.

### D10 · Qp3i-15 · `n * d`
- **Decided (2026-12-17):** Recommended: both orders. (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
fn nd(n: Int, d: Duration) -> Duration: n * d   # 5016 today; d * n works
```
- **Recommended:** accept both orders: one `op_multiply(left: Int, right: Duration)` in `time.ista`, as `decimal` does.
- Alt: `d * n` only.
- **Breaks:** nothing. **Peers:** Kotlin, Swift, Rust, Go accept both.

### D11 · `time` has no subtraction (side finding)
- **Decided (2026-12-17):** Recommended; the spec states `d / n` truncates and panics on 0 (Int `/` gives a Float). (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
const elapsed = end - start   # Time - Time: no operator today
const earlier = t - 1h        # Time - Duration: none
const left = budget - spent   # Duration - Duration: none; also no -d, no d / n
```
- **Today:** only `t + d`, `d + d`, `d * n`; elapsed time between two `Time`s can't be computed.
- **Recommended:** add `t - t → Duration`, `t - d → Time`, `d - d`, unary `-d`, `d / n` (Int, truncating), in `time.ista`.
- Alt: only `t - t` and `d - d`.
- **Breaks:** nothing. **Peers:** Kotlin, Swift, Rust (`Instant - Instant`), Go `Sub`/`Add(-d)` all have them.

### D12 · Qp3i-13 · Regex replacement forms, and `split` with groups
- **Decided (2026-12-17):** Recommended: JavaScript's full replacement set; `split` drops groups. (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
Regex{"b"}.replace("abc", "[$`|$']")   # a[a|c]c
Regex{"(,)"}.split("a,b")              # a|b
```
- **Today:** JavaScript's whole replacement set (`$&`, `$1`, `$<n>`, `$$`, `` $` ``, `$'`, two-digit `$nn` with JS's fallback); `split` drops groups.
- **Recommended (scouts, against the original file):** state JS's full set, as the spec's "as JavaScript does" already implies; `split` never includes groups.
- Alt (original): only four forms, others verbatim: needs our own expander and differs from JS.
- **Breaks:** nothing. **Peers (split):** Go, Rust, Java exclude groups; JS/Python include them (with `undefined`, which `Array<String>` can't hold).

### D13 · Qp3i-14 + side finding · Search-start parameters
- **Decided (2026-12-17):** Recommended; a negative `from` counts from the end, the language's index rule (strings clamp it to 0 today). (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
s.indexOf("a", 2)       # ok
s.lastIndexOf("a", 2)   # 5004: takes 2 arguments
xs.indexOf(3, 2)        # 5004: Array.indexOf has no `from`
```
- **Today:** only `strings.indexOf` takes `from`: one name, two shapes.
- **Recommended:** `from` on `indexOf` and `lastIndexOf` of both `String` and `Array` (JS's signatures). `startsWith(x, pos)` and `split`'s limit stay out (ranges cover them), stated.
- Alt: drop `from` from `strings.indexOf` too.
- **Breaks:** nothing. **Peers:** JS has `from` on all four.

### Types and inference

### D14 · B139 · An unreduced type `match` and its cases
- **Decided (2026-12-17):** Recommended: fits the union of its cases. (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
type Num<T> = match T: case String: Int; case _: Int
fn d<T>(x: Num<T>) -> Int: x    # 5001 today
```
- **Today:** an unreduced `Num<T>` is opaque, equal only to itself (§4.6 says so).
- **Recommended:** it fits the union of its cases' types (each `infer` at its bound), for fitting and member/template lookup; a recursive case bounds as unbounded.
- Alt: keep opaque.
- **Breaks:** nothing (only accepts more). **Peers:** TypeScript's conditional-type constraint is its branches' union.

### D15 · B170 · `U & { y: String }` where `U` has field `x`
- **Decided (2026-12-17):** every written meet empty for every instantiation is reported (the rule below). (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
fn a<U: { x: Int }>(u: U & { y: String }) -> Int: take(u)   # take<T>(v: { x: T, y: String })
```
- **Today:** `u.x` and `u.y` read fine, but the call is 5002 "no `take` takes".
- **Rule:** a written meet that is empty for every instantiation is reported where it is written, `Int & String` included. A struct type is exact (§8.5), so `U & { y: String }` under `U: { x: Int }` holds no value: reported at the parameter, suggesting `U & { x: Int, y: String }`.
- Alt (rejected): report only this struct case. Alt (rejected): read a meet's fields from all members, so the call fits (makes struct types non-exact in meets).
- **Breaks:** every written meet no instantiation fills becomes an error, `Int & String` and such parameters included. **Peers:** TS intersections are open, so no direct twin.

### D16 · B208 · A literal assigned to a `let` of a literal union
- **Decided (2026-12-17):** Recommended: narrows to the literal; `== E.C` decides as `is` does. (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
type S = "a" | "b" | "c"
let x: S = "a"
if x == "c": …    # never decided today; TS knows x is "a"
```
- **Today:** the assignment widens `"a"` to `String`, which lands in every member, so nothing narrows (matches §11.3 text).
- **Recommended:** narrow to the literal; widen to the base only where the declared type holds the base. And `y == E.C` decides as `y is C` does (one rule).
- Alt: keep §11.3 as is.
- **Breaks:** new 5421/unreachable warnings in such code. **Peers:** TypeScript narrows exactly so.

### D17 · B236a · Collection-literal items as agreeing producers
- **Decided (2026-12-17):** Recommended. (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
const z = if k: [Result.Ok(1)] else: [e()]   # e() -> Result<Never, String>; 5005 today
```
- **Today:** `if k: Result.Ok(1) else: e()` agrees; wrapped in `[…]` it doesn't.
- **Recommended:** a collection literal's items, and items nested in branches, link as producers (§4.3 "several values taking one type").
- Alt: branches and results only, as §4.3 lists now.
- **Breaks:** nothing. **Peers:** TS/Kotlin infer the element type across literals.

### D18 · B236b · Joining two closed instantiations of one covariant type
- **Decided (2026-12-17):** Recommended: pointwise join. (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
const r = if k: o() else: e()   # Result<Int, Never> vs Result<Never, String>; 5005 today
```
- **Recommended:** the pointwise join, `Result<Int, String>`, for covariant parameters (needed for B238).
- Alt: refuse; the writer annotates.
- **Breaks:** nothing. **Peers:** Kotlin and Scala take the lub pointwise.

### D19 · B450 · A fresh collection literal widening an invariant part
- **Decided (2026-12-17):** Recommended, worded as §4.3's "a literal stays open". (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
fn keys(c: Bool, k1: "a", k2: "b"):
  const m = if c: [k1: 1] else: [k2: 2]   # Map<String, Int> today; §4.3 says 5005
```
- **Today:** a value just built widens its invariant parts in a join, against §4.3.
- **Recommended:** change §4.3: a freshly built literal may widen invariant parts (no alias sees it narrower, so it's sound). Code stays; the known-bug file's 5005 goes.
- Alt: follow §4.3 and refuse.
- **Breaks:** nothing. **Peers:** TS widens array/object literals the same way.

### D20 · B242 · A mapped entry over a member parameter
- **Decided (2026-12-17):** Recommended: 5135. (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
struct F<K in "a" | "b"> { m: { [P in K]: Int } }
fn f(x: F<"a">) -> Bool: x.m    # checks today: the field is the error type, misfit swallowed
```
- **Recommended:** 5135 at `[P in K]` when `K` is a member parameter; an opaque-key reading can come later.
- Alt: a one-field struct with an opaque key (TS allows mapped types over generic keys).
- **Breaks:** such declarations become errors (none known in use). **Peers:** TS accepts.

### D21 · Qp4d-1 · A top-level union case holding `infer` beside fixed members
- **Decided (2026-12-17):** an error, by extending 5892 (the rule below). (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
type Opt<T> = match T:
  case infer V | None: V    # never matches: the subject arrives one member at a time
  case _: Never
```
- **Today:** silently `Never` (`const a: Opt<Int?> = 1` → 5001), no warning. `match (T,)` with `(infer V | None,)` works.
- **Rule:** a top-level union case holding `infer` beside fixed members is an error, 5892 extended (it already refuses `exactly U` for the same distribution reason), with its `match (T,)` hint. No new diagnostic.
- Alt (rejected): keep the meaning and warn at the case that it never matches. Alt (rejected): read it member by member as an `or`: one pattern, two meanings by position.
- **Breaks:** such cases, silently `Never` today, become errors (5892). **Peers:** TS `T extends infer V | null` users expect the member-by-member reading, hence the error with its hint.

### Lifetimes

### D22 · Qp3c-1 · A requirement's (or function type's) `esc` is a claim
- **Decided (2026-12-17):** Recommended: a claim callers trust. (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
trait SelfLinker: fn linkSelf(esc self: Self)
fn run<T: SelfLinker>(esc x: T): x.linkSelf()   # 5183 "never kept, drop esc" today
fn plain<T: SelfLinker>(x: T): x.linkSelf()     # accepted today
```
- **Recommended:** a requirement's and a function type's words are claims callers trust, as a native's are (§6.1): `run` is clean, `plain` is an error offering `esc`. Same fix as W3 in `unseenGiven`.
- Alt: only a body's actions keep; the warning stands.
- **Breaks:** generic code passing plain params to `esc` requirements now errors. **Peers:** Rust `'static`, Swift `@escaping` in trait/protocol signatures.

### D23 · Qp3c-2 · A value read through `WeakRef.deref()`
- **Decided (2026-12-17):** Recommended: a temporary local isn't a hold. (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
ista async fn stops(keeper: WeakRef<Keeper>):
  if keeper.deref() is Keeper as k: k->running = none   # releases its own future
keeper->running = stops(WeakRef(keeper))                # 5720 cycle today
```
- **Recommended:** a `deref()` result held in a local no `await` outlives isn't a hold the cycle rule counts. Conservative: only that case.
- Alt: a frame holds all its locals: refuse (then §16's "a call releasing its own future runs on" is untestable).
- **Breaks:** nothing. **Peers:** Swift `guard let self`, Rust `Weak::upgrade`, JS `deref()`.

### D24 · Qp3c-3 · `/std/testing`'s transient and a test program's futures
- **Decided (2026-12-17):** Recommended: the general callee-reach rule; p2k first finds a program whose verdict it changes, and builds the checker change only with that repro (else the spec states the rule and the item records no observable change). (human: the lead's leans)
```ista
# /std/testing: transient let met: Shared<Array<A>?>   (generic: may reach any future)
```
- **Today:** every async future holds every transient of the program, so importing `/std/testing` (or sharing a conformance batch) can flip a verdict.
- **Recommended (scouts, against the original file):** a future holds the transients its call may reach through its callees (the `#callees` table exists): one general rule, fixing test builds and batches alike.
- Alt (original): a std-only rule for generic std transients (a double standard). Alt: F39, `Mock` names its calls' type, deleting the transient.
- **Breaks:** nothing; fewer false 5720s.

### D25 · B87 · Unseen code giving back a global
- **Decided (2026-12-17):** Recommended: B202's "may give back" fact, extended with "a global". (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
ista fn settleAny(t: any(Homed), n: Node): t.homeOf()->next = n   # homeOf() returns `ista const homes`
const f = if flag: ista fn(): homes else: ista fn(): homes
settleCb(f, n)                                                     # both pass today
```
- **Today:** the generic and direct-closure forms are caught (5721); `any(Trait)` calls and joined function values aren't.
- **Recommended:** reuse B202's decided "may give back" fact on function values (survives joins, fields, parameters), extended with "a global" (any global, not which); an `any(Trait)` call takes it from the program's witnesses.
- Alt (A): a pseudo-input "any global" for every unseen result: over-rejects app state in `ista const`. Alt (B): precise per-instantiation summaries.
- **Breaks:** writes into what such code returns may now report 5721; workaround: write where the global is named.

### D26 · B901 · 5230 depends on the function's mark
- **Decided (2026-12-17):** `clone` is required in every mark (the rule below). (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
fn reads() -> String:
  const held: any(Named) = Tag
  const kept = keeps(held)    # 5230 here, needs clone(held)
  …held.name()
# same body in an `ista async fn` with `await keepsLater(held)`: clean
```
- **Rule:** `clone` is required in every mark: §7.2 counts code running unseen as a possible writer, whatever the function's mark, so the `ista async` twin reports 5230 like the unmarked form. No rule in `rules/copies` depends on the mark.
- Alt (rejected): no `clone` needed in any mark (copy-on-change keeps both holders apart).
- **Breaks:** `ista async` code handing a held value to a call that may keep it now needs `clone` (5230); `invalid-kept-trait-objects.ista` and the combinations grid line citing B901 flip. **Peers:** Swift's CoW values need no copy here; the language's §7.2 rule asks for one.

### Marks and kinds

### D27 · B145 · An unbounded type parameter and the implicit `DataKind<Never>`
- **Decided (2026-12-17):** Recommended. (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
fn f<S: { k: Tag }>(s: S) -> Int: …          # S is implicitly DataKind<Never> (simple)
fn h<U: Tag>(w: W<U>) -> Int: f(w)           # passes today
live fn caller(w: W<Socket>) -> Int: h(w)    # so live Socket reaches f unjudged
```
- **Recommended:** a type parameter meets a `DataKind` only where its own bounds imply it: `h` is 5134, and writes `U: Tag & DataKind<Never>` or a mark.
- Alt: re-check at instantiation (C++-template style, late errors).
- **Breaks:** generic code forwarding unbounded params into simple-kinded ones. **Peers:** Rust: `T: Send` never follows from nothing.

### D28 · B196 · An unused `const` holding a timer in simple code
- **Decided (2026-12-17):** Recommended: 5613. (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
fn a(): const timer = time.delay(1s); ()   # clean today
fn b(): _ = time.delay(1s)                 # 5613
```
- **Recommended:** a variable no use bounds settles as the calling code's kind (§9.2 already implies it), so `a` is 5613 too; §9.2 gains one clause saying so.
- Alt: an unused variable leaves the kind open (accept).
- **Breaks:** simple code with unused timer consts. **Peers:** none comparable.

### D29 · B245 · `Fn`'s slot named `Kind` holds a mark
- **Decided (2026-12-17):** Recommended, `DataKind`'s argument renamed alike (no punning, one rule for both). (lead, on the human's delegation, after `research/decisions-review.md`)
```ista
Fn<…, gives Kind: Persistence = Never, …>   # §19.1 prelude; it holds a mark, not a kind
```
- **Recommended:** rename the slot `Mark` (free since the `Mark` type is gone), and the code's `simpleKind`/`isSimpleKind`/`kindSlotOf` names with it (one `tsm rename` sweep, 29 files). Consider `DataKind<M>`'s argument too.
- Alt: keep `Kind`.
- **Breaks:** code naming the slot `Kind:` in `Fn<…>`.

### D30 · Qk-1 · two conversions of one function and `==`
- **Decided (2026-12-17):** transparent: a conversion of `f` equals another conversion of `f` between the same types. §6.4 already defines function equality as "the same body with equal captures", which a conversion keeps; unequal would contradict it. (lead, on the human's delegation to decide clear cases)

### D31 · Qp6-1 · 5411 on `!` in test modules
- **Decided (2026-12-17):** 5411 is not reported in test modules: with `assertOk` gone (D5), `!` is the test unwrap; Rust's `unwrap` and Swift's `try!` don't warn in tests either. (lead, as D30)
- **Extended (2026-12-17):** nor in std modules, which must check with no diagnostic and use `!` only on values known present, so the std's hand-rolled "value or panic" copies go (D5). (lead, p2j)

### D32 · Qp6-1 · `!` on a `Result` whose error isn't `Error`
- **Decided (2026-12-17):** `!` panics with the error's `toString` when it is `Stringable`, and is refused otherwise, as Rust's `unwrap` needs `E: Debug`. (lead, as D30)

### D33 · B100, B101 · a field default reading its own struct
- **Decided (2026-12-17):** a read of one field (`.`, `->`) never needs the others, so it reads that field alone; `is` and `match` judge the whole struct (emptiness, exhaustiveness), so they need every field typed, its own among them: the default's field writes its type, else 5112 names the field and suggests writing it. (human, through the lead)
```ista
shared struct A:
  x = 1
  f = fn(a: A) -> Int: a->x          # checks: reads x alone
  g = fn(a: A) -> Bool: a is A{x}    # 5112 at g: write `g: fn(A) -> Bool`
```
- Rejected: (b) every own-struct read through `->` or a pattern needs the type written: splits `.` from `->`. (c) the algebra counts a field being typed as inhabited: carves inhabitation out of emptiness and exhaustiveness.
- **Breaks:** nothing; `->` reads that were 5112 check.

### D34 · p2d QA · a mapped type over a union naming a member parameter
- **Decided (2026-12-18):** a mapped type's key set is "over a member parameter" (§8.1, 5135) when any member of its union is one: the keys still depend on it. (human)
```ista
{ [P in K]: Int }         # 5135 at K
{ [P in K | "c"]: Int }   # 5135 at K too
```
- Rejected: accepting the union as a known key set: `| "c"` would bypass 5135.
- **Breaks:** programs writing such a union, accepted silently before.

Reply `defaults` to accept every Recommended.

### D35 · p4 · a type `match` whose subject reaches it through another alias
- **Decided (2026-12-19):** such a match names no type: 5106 at the match reached again and at each alias whose body the cycle resolved (§4.6), as `keyof(A)` follows the "known first" rule. (lead)
```ista
type P<T> = match Q<T>: case _: Int
type Q<U> = Array<P<U>>   # 5106 at P and at Q
```
- **Today (before p4):** the checker crashed ('type matches' had no stand-in).
- Note: the report position follows resolution order; revisit §4.6 if resolution is reordered.
- **Breaks:** nothing; a crash becomes a diagnostic.

### D36 · F39 · a type `match` binds a function type's parameters as one tuple
- **Decided (2026-12-19):** a `...infer` at `Fn`'s `Args` (`Fn<...infer A, …>`), or as a function type's rest (`fn(...infer A) -> infer R`), binds the parameters as one tuple, each item with its words (§6.4); over a generic `Fn<A, R, M>` with a pack `A` it binds the pack (§4.6, §8.1). A `&` parameter matches nothing. Option (b) of research/f39-options.md; the spelling is proposal 12's. (human)
```ista
type ArgsOf<F> = match F:
  case Fn<...infer A, infer R, infer M, infer S>: A
ArgsOf<fn(String, mut Int) -> Bool>   # (String, mut Int)
```
- **Today:** 5690 (`infer A` is neither a tuple nor a pack), so `/std/testing` reads calls back through the transient `_metCalls`, behind B910.
- **Rejected:** (a) a struct taking a pack (users still write the tuple, bigger change); (c) `Mock<A>` over the argument tuple (11 annotations change, a `mut`/`esc` target's mock type can't be written).
- **Breaks:** `Mock<F>` turns invariant in `F` (a type `match` over it, §8.1); no written test changes.
