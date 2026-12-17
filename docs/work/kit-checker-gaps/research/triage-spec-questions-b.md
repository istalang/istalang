---
description: triage of language-coverage spec questions Qp3i-16 to Qp6-1 against main f768a0405 — status, today's behaviour (run), readings, assessment, work size and grouping; read before phasing or deciding them
status: active
last_updated: 2026-12-17
---
# Triage · spec questions, part B (Qp3i-16 … Qp6-1)

Source: `docs/work/done/language-coverage/spec-questions.md` lines 276–604. Checked against main
f768a0405 (CLI `dist/cli/main.js`, built from it), `decisions.md`, `tracker.md`, `git log` since
2026-12-14. Every example was run in a scratch dir; outputs quoted.

## Summary

| id | title | § | status on main | rec. | my view | work | size |
|---|---|---|---|---|---|---|---|
| Qp3i-16 | futures: empty lists, quorum errors, timeout ties | 19.2 | open (code matches rec.) | state today's | agree | spec | S |
| Qp3i-17 | rpc: handler panic, waiting, taken-then-let-go | 19.2 | open | `Err unanswered` on panic | **disagree** on the panic arm | spec | S |
| Qp3i-18 | log from live code | 19.2 | open (code matches rec.) | at once, time made | agree | spec | S |
| Qp3i-19 | json: beyond-Float numbers, `-0` | 19.2 | open (code matches rec.) | refuse; `-0`→`0` | agree, plus a message fix | spec + stdlib msg | S |
| Qp3i-20 | WeakMap/rpc/fanout are ista-only | 19.2 | open (checker enforces, 5607) | a sentence per row | agree, one sentence not three | spec | S |
| Qp3i-21 | prelude fragment vs its source | 19.1 | open | signatures, not externs | agree, plus a drift test | spec (+ test) | S/M |
| Qp3i-22 | random in live code | 19.2 | open (code matches rec.) | callable, not replayed | agree | spec | S |
| Qp2-1 | Array safe `get` | 10.2/19.3 | open | A: §10.2 says `at` | agree | spec | S |
| Qp3a-1 | recursive lambda | 4.4 | **answered by spec** (§6.4 named lambdas) | A: local fn | **neither**: named lambda | spec pointer | S |
| Qp3f-1 | `case Never` | 11.3 | open (warning 5422) | B: warning | agree | spec | S |
| Qp3d-1 | declared struct → anonymous struct type | 5.2 | **answered** (§5.2 "Nominal to anonymous struct"; main accepts) | A: refuse | **disagree** — B is spec and code | none (close) | – |
| Qp3c-1 | requirement's `esc` parameter keeps | 6.1 | open (5183 wrongly warned) | (a) claims | agree; same rule as W3 | checker (lifetimes, `unseenGiven`) | S/M |
| Qp3c-2 | frame hold via `WeakRef.deref()` | 16 | open; callers now **agree** (both 5720) | (b) accept | agree | checker (cycle rule) | M |
| Qp3c-3 | `/std/testing` transient vs verdicts | 16/18 | open | (b) std-instance rule | prefer a general rule (call reach) | checker (lifetimes transients) | M |
| Qp4a-1 | select winner's call argument | 15.4/16 | open (B900 live) | (a) arg is the call's | agree | spec + lowering/runtime | M |
| Qp4d-1 | top-level union case with `infer` | 4.6 | open (silent `Never`, no warning) | (a) + warning | agree | spec + checker | S/M |
| Qp4d-2 | getter requirement twice as field | 8.2 | **answered** (4245200d2) | (a) 5810 | agree | spec sentence; message cites proposal | S |
| Qp6-1 | value out of a `Result` | 19.1/10.4 | open (todo per decisions.md) | (a) `!` on Result | agree | spec + checker + lowering + std cleanup | M |

## Details

### Qp3i-16 · §19.2 `futures` · Empty lists, `quorum`'s errors, `timeout` ties
- **Status:** still open; spec line 31 of `19-standard-library/02-standard-modules.md` unchanged.
- **Today:**
  ```
  all([]) → Ok([])   allSettled([]) → []   any([]) → Err([])   quorum(0, []) → Ok([])
  race([]) → panic: futures.first was given no futures.
  quorum(3, [bad e2 20ms, ok 1 5ms, bad e0 10ms, ok 3 30ms]) → Err(["e2","e0"])   # seen so far, position order
  timeout(v(7) already resolved, 0s) → 7          timeout(time.delay(10ms), 10ms) → value wins
  timeout(slow(7, 10ms), 10ms) → none              # value resolves one step after its own timer
  ```
- **Question:** state empty-list results, which errors `quorum` gives, and timeout tie-breaks.
- **Rec.:** state current behaviour.
- **Assessment:** agree. Matches JS: `Promise.all([])` → `[]`, `allSettled([])` → `[]`,
  `any([])` rejects with an empty `AggregateError`. `race([])` panicking beats JS's forever-pending.
  `quorum` "errors seen, position order" is the cheap, early answer (no waiting for stragglers),
  consistent with `all` returning the first `Err` early. Tie: falls out of `first`'s rule ("lowest
  position among those resolved before the await"), `future` being case 0 — state it as a
  consequence, not a new rule. Worth one clause: a value whose own call waits the same duration
  resolves a step later and loses (observed above). Side note: `Duration` has no `-`, so `d < 0s`
  is reachable only through `d * n`.
- **Work:** spec-only, S. Tests exist in `src/stdlib/futures/futures.test.ista`; add empty-list and
  `quorum` error-order cases if not pinned.
- **Group:** std-module spec statements (Qp3i-16…22).

### Qp3i-17 · §19.2 `rpc` · A handler's panic, and a call taken then let go
- **Status:** still open.
- **Today:** handler panic panics the instance (caller included, same instance):
  ```
  panic: boom
  at /pkg/main.handler (/pkg/main:5:14)
  at /std/rpc.onMessage<Int, Int> (/std/rpc:39:25)
  ```
  Taken-then-let-go (caller loses a `select` after the server took the call): the handler still
  runs, reply dropped — log shows `[1]`. No server: the call waits while the method lives (code).
- **Question:** what the caller gets on a handler panic; state the other two.
- **Rec.:** caller gets `Err` code `unanswered`; the other two as today, stated.
- **Assessment:** disagree on the panic arm. `rpc` is "between the executions of one instance"
  (`Method` is a shared struct, not sendable), and §12 says a panic "stops the instance at once …
  frozen". Caller and server are one instance, so there's no caller left to receive an `Err`; turning
  the panic into a reply would mean catching panics, which §12 forbids everywhere else
  (`runtime.isolate` is the one sanctioned boundary). Peers: Erlang `gen_server:call` exits the
  caller when the server crashes; Go `net/rpc` handler panic kills the process. State instead: "a
  handler's panic is its instance's (§12); a handler that can fail returns a `Result` as its `R`,
  or isolates the work (`runtime.isolate`)." Agree with the other two as stated.
- **Work:** spec-only, S. Test for taken-then-let-go in `src/stdlib/rpc/rpc.test.ista` if absent.
- **Group:** std-module spec statements.

### Qp3i-18 · §19.2 `log` · Logging from live code
- **Status:** still open (spec row 27 unchanged).
- **Today:** live records print at once, each stamped when made:
  ```
  {"fields":{},"instance":"d13e…","level":"info","message":"first","time":"…16.098Z"}
  {"fields":{"n":1},"instance":"d13e…","level":"info","message":"second","time":"…16.120Z"}
  ```
- **Rec.:** at once, stamped with the time it was made. **Assessment:** agree; that's what every
  ordinary logger does, and live code has no segment to wait for. Also state `instance` is the live
  run's id.
- **Work:** spec-only, S. **Group:** live-code rows (with Qp3i-20, Qp3i-22).

### Qp3i-19 · §19.2 `json` · Numbers beyond a Float, and `-0`
- **Status:** still open; B851 (whole number with fraction losing digits) still open.
- **Today:**
  ```
  parse<Json>("1e400")  → Err "Not JSON: JSON can't hold the number Infinity."
  parse<Json>("1e-400") → Ok(0)       parse<Json>("-0") → Ok(0)    parse<Int>("1.0e2") → Ok(100)
  parse<Int>("123456789012345678901234567890") → Ok(exact)
  ```
- **Rec.:** refuse a number no Float or Int holds; `-0` reads as `0`, stated.
- **Assessment:** agree. Go (`encoding/json`: "value out of range") and Rust `serde_json`
  ("number out of range") refuse overflow and round underflow to 0; JS/Python give `Infinity`,
  which Istalang can't carry in JSON. `-0` → `0` is harmless: `0.0 == -0.0` (§10.2) and `toString`
  already prints `0.0` for `-0.0`. Spec should say "underflow rounds to 0" explicitly. Fix the
  message: the JSON text holds `1e400`; it's beyond a `Float` (e.g. "a number beyond a Float's
  range").
- **Work:** spec + std message (`src/stdlib/json`), S. **Group:** with B851 (same reader).

### Qp3i-20 · §19.2 · `WeakMap`, `rpc` and `fanout` are ista-only
- **Status:** open in spec; enforced by the checker:
  ```
  live async fn main(): fanout.create<Int>()
  → error 5607: live code calls nothing ista: 'create' is ista (§9.1).
  ```
- **Note:** the "§15.3 says so for inboxes" premise is loose: it's §9.1 ("a slot … and so an inbox"
  is ista data).
- **Assessment:** agree; but one sentence heading §19.2 (or in §9.1's list) — "modules built on
  slots, `inbox`, `collections`' `WeakMap`, `rpc` and `fanout`, are ista code" — is one home, not
  three copies (DRY).
- **Work:** spec-only, S. **Group:** live-code rows.

### Qp3i-21 · §19.1 · The prelude fragment and its source
- **Status:** open; drift confirmed in `src/stdlib/prelude/prelude.ista`: `shared struct Slot<T>` (626
  `ista fn Slot.create … new Slot<T>{}`), `shared struct Resolver` (223), `K fn resolve/tryResolve/
  Resolver.of/Resolver.at/onCancel/onAwait` with bodies, `fn deref` with body, `ista async fn result`
  (574) vs the spec's `extern ista fn result … -> Future<…>`; `spawn` is `extern ista fn` (589).
- **Rec.:** present the fragment as signatures, not externs. **Assessment:** agree. Add a test
  holding the fragment's signatures to the prelude's (as `test/vscode-grammar.test.ts` holds
  keywords to the scanner) so it can't drift again ("derive, never mirror").
- **Work:** spec S; + drift test M. **Group:** spec hygiene.

### Qp3i-22 · §19.2 `random` · Draws in live code
- **Status:** open in spec; code: `src/runtime/random-draws.ts` seeds a live run from the host seed,
  its name and the count of live starts; never persisted. Two runs: `{"a":157283,…}`, `{"a":560158,…}`.
- **Rec.:** callable; live draws aren't replayed. **Assessment:** agree (the banner already says it).
- **Work:** spec-only, S. **Group:** live-code rows.

### Qp2-1 · §10.2, §19.3 · Does an `Array` have a safe `get`?
- **Status:** open. `xs.get(0)` → `error 5214: Array<Int> has no field or method 'get'`; §10.2 line 72
  still says "as `Array` and `Map` do".
- **Rec.:** A (§10.2 names `at`). **Assessment:** agree. JS has exactly `arr.at(i)` / `map.get(k)`,
  and §19.3 follows JS names; Kotlin `getOrNull`, Rust `get` for both — but a second name for one
  read is a double standard.
- **Work:** spec-only, S. **Group:** spec hygiene.

### Qp3a-1 · §4.4 · How a recursive lambda refers to itself
- **Status:** **answered by the spec already** — §6.4 line 45 "Named lambdas": `const fact = fn f(n:
  Int) -> Int: …`, the name visible only in its body. The question's premise ("a lambda has no name")
  is wrong.
- **Today:**
  ```
  const f: fn(Int) -> Int = fn go(k): if k <= 1: 1 else: k * go(k - 1)   → runs, 120
  const go: fn(Int) -> Int = fn(k): … go(k - 1)  → 4002 'go' is used before its declaration
  fn go(k: Int): … go(k - 1)                    → 5007 'go' is recursive, so it needs a declared return type
  ```
- **Readings:** A (local named fn) is wrong: a local `fn` without a return type is 5007, so §4.4's
  exception can't mean it. B (a `const` in scope in its own initializer) is unneeded.
- **Assessment:** neither; the exception is the named lambda. Reword §4.4: "unless it is a named
  lambda (§6.4) taking its result from the function type it is expected as". Matches JS named
  function expressions. Already tested (`test/conformance/06-functions/04-function-types-and-closures/functions.ista:51`).
- **Work:** spec pointer, S. **Group:** spec hygiene.

### Qp3f-1 · §11.3 · Is `case Never` refused, or ruled out?
- **Status:** open. `case Never: 1` → `warning 5422: No value reaches this case…`, as `case Bool` on
  `Int | String` does; `invalid-pattern-names.ista:4` defers to this question.
- **Rec.:** B (warning). **Assessment:** agree: a pattern matching no value is the unreachable-case
  family, not a malformed name; Kotlin/Swift warn on impossible type checks, none errors.
  Split §11.3's sentence so `Never` isn't paired with the generic-alias error.
- **Work:** spec + one conformance case, S. **Group:** spec hygiene; with Qp4d-1 (unreachable cases).

### Qp3d-1 · §5.2 · A declared struct converting into an anonymous struct type with its fields
- **Status:** **answered, as Reading B.** §5.2 line 70 "Nominal to anonymous struct" (since
  59c6d903f, 2026-12-03): "`struct Pixel { y: Int, x: Int }` fits `{ x: Int, y: Int }`, and the
  conversion copies the value". Main accepts the example:
  ```
  fn f(q: Point) -> { y: Int, x: Int }: q          → runs, {"x":1,"y":2}
  fn h(q: { y: Int, x: Int }) -> Point: q          → 5001 (other direction stays nominal)
  fn k(q: Point) -> { x: Int }: q                  → 5882 (exactly its fields)
  ```
  The question's "today 5001" no longer holds (the p3d branch predates the fix or used another
  form). Covered by `variance-conversions.test.ista`, `conversions.test.ista` (Pixel).
- **Rec.:** A. **Assessment:** disagree with the file; B is spec and code. Go does the same (a named
  struct is assignable to an unnamed struct type with identical fields).
- **Work:** none — close it. **Group:** —

### Qp3c-1 · §6.1 · Does passing a parameter to a requirement's `esc` parameter keep it?
- **Status:** open; 5183 still listed uncovered.
- **Today:**
  ```
  fn runSelfLink<T: SelfLinker>(esc x: T): x.linkSelf()
  → warning 5183: 'x' is never kept after the call; drop 'esc' (§6.1).
  fn runPlain<T: SelfLinker>(x: T): x.linkSelf()           → accepted (unsound under (a))
  fn viaFn<A>(f: fn(esc A) -> Unit, esc a: A): f(a)        → warning 5183 (same bug, function value)
  fn viaFnPlain<A>(f: fn(esc A) -> Unit, a: A): f(a)       → accepted
  ```
- **Rec.:** (a) a requirement's words are claims callers trust. **Assessment:** agree. Rust and Swift
  both treat a trait/protocol signature as the contract a generic body relies on (`'static`,
  `@escaping`). §6.1 already gives natives this rule, and proposal 25B rule 5 (the `unseenGiven`
  banner) already lists "a requirement's with no witness" beside "a function value's" as unseen code
  whose `esc` filler "may come to hold".
- **Relation to W3:** same rule, two callee kinds. W3 (`design.md` § Escape words) is the function-
  value arm (§6.4, `viaFn` above); Qp3c-1 is the requirement arm (`runSelfLink`). Both fail at the
  one home, `unseenGiven` (`rules/lifetimes/analysis/calls/unseen-given.ts`), whose banner covers
  both. W3's root-cause step should run both repros; if the gate (`calledInput(…) === undefined`
  in `calls.ts`) is shared, one fix closes both; if requirements route elsewhere
  (`unseen/index.ts` `UnseenCall`), the fix still lands in `unseenGiven`, not a second mechanism.
  Fold Qp3c-1 into W3: no spec edit needed beyond one clause in §6.1 ("a requirement's or a function
  type's words are its claims, as a native's are").
- **Work:** checker (lifetimes), S/M with W3. Tests: conformance for both arms (5183 then covered,
  plus the plain-parameter error offering `esc`).
- **Group:** W3 (kit-checker-gaps P1a).

### Qp3c-2 · §16 · Does a frame's hold of a value read through `WeakRef.deref()` close a cycle?
- **Status:** open, but changed: both callers now refuse (they agree, at reading (a)):
  ```
  14:3 error 5720: What is written here may already reach what it is written into, so this makes a
  cycle holding Keeper … (async `_main`)
  18:3 error 5720: … (sync `syncMain`)
  ```
  No commit since 12-15 names it; the agreement is incidental.
- **Rec.:** (b) a value read through `deref()` into a variable no `await` outlives isn't a hold.
- **Assessment:** agree. It's the canonical weak-self pattern: Swift `guard let self = self`,
  Rust `Weak::upgrade()`, Kotlin/JS `WeakRef.deref()` all give a temporary strong ref that ends
  before the next suspension; refusing it makes §16's "a call that releases the last holder of its
  own future runs on" untestable (p3c: §16.15 uncovered). Keep it conservative per the lifetimes
  memo: only a `deref()` result held in a local that no `await` outlives is exempt.
- **Work:** checker (lifetimes cycle rule: what a future's frame holds across `await`s), M.
  Tests: §16.15 conformance case.
- **Group:** with Qp3c-3 (same cycle rule's "what a future holds"); B87 (unseen code and globals).

### Qp3c-3 · §16, §18 · Does `/std/testing`'s transient count against a test program's futures?
- **Status:** open. Mechanism confirmed: `Lifetimes`' `transients` are every module's
  (`checker.inputs.modules()`, `lifetimes.ts:86`), and `type-facts/transients.ts` makes every async
  future hold every transient whose cell may reach a disposable — "a constant over-approximation that
  needs no mapping between callers and callees". `/std/testing`'s `_metCalls` declares `transient let
  met: Shared<Array<A>?>`. A minimal repro of a flipped verdict wasn't found (writing a future into a
  fresh or parameter handle is accepted with and without a reaching transient), but batches and test
  builds share the program-wide set, so the risk stands.
- **Rec.:** (b) a std transient of a generic type counts only at its instances.
- **Assessment:** prefer a general rule over a std-only one (a double standard): a future holds the
  transients its call may reach through its callees (the `#callees` table already exists), not every
  transient of the program. That fixes test builds and conformance batches alike. Alternative that
  deletes the cause: F39 (let `Mock` name its calls' type) removes `_metCalls`' rendezvous transient
  entirely.
- **Work:** checker (lifetimes transients, `given.ts`), M. Or F39 (bigger, std + type system).
- **Group:** Qp3c-2; F39.

### Qp4a-1 · §15.4, §16 · Is a winning `select` case's call argument one of the case's holdings?
- **Status:** open; B900 still live:
  ```
  winner-argument-disposal.ista → ["held:0","held:1"]   (spec-outcome ["held:1","held:1"])
  ```
  §15.4 lines 32/34 unchanged.
- **Rec.:** (a) the argument is the call's, released when the winning call ends. **Assessment:**
  agree. Rust's `select!`: an async fn's future owns its arguments and drops them when its body
  ends, before the select returns; JS GC-equivalent. (a) also makes awaited, closure-started and
  `select` forms agree (one rule). Spec: §15.4's list names awaitables a case holds, not values its
  call takes.
- **Work:** spec clause + lowering/runtime (select case holdings), M. Tests: B900, its known-bug file,
  grid `schedules`.
- **Group:** concurrency/disposal (B651 / Qp3e-1, same `select` holdings machinery).

### Qp4d-1 · §4.6 · Can a top-level union case holding `infer` beside fixed members ever match?
- **Status:** open; silently gives `Never`, no warning:
  ```
  const a: Opt<Int?> = 1                    → 5001 Expected Opt<Int?>, found Int.
  const b: Item<Int?> = 1                    → ok (positional)
  const c: Bx<Array<String> | Int> = "s"     → 5001
  ```
- **Note:** the file says (b) "breaks `RowOf`", but `RowOf` (`_attempts.ista:23`) matches `(W,)`,
  positionally; only a (b) applied in positions too would break it.
- **Rec.:** (a) keep; warn that the case never runs. **Assessment:** agree, with the warning made
  static: at a case's top level the subject always arrives one member at a time, so a union pattern
  with a fixed member and `infer` can never match — warn at the alias, suggesting `match (T,)` or
  `case None: …` first. (b) only at the top level would give one pattern two meanings by position
  (punning). TS programmers may expect (b) (`T extends infer V | null`), which is why the warning
  must exist.
- **Work:** spec + checker (type-match case analysis, unreachable-case warning), S/M. Test in
  `test/conformance/04-types/06-type-aliases/`.
- **Group:** with Qp3f-1 (unreachable-case warnings, 5422 family).

### Qp4d-2 · §8.2 · Which code refuses a trait's getter requirement written twice as a field?
- **Status:** **answered** by 4245200d2 (2026-12-16) as (a):
  ```
  3:3 error 5810: This trait already requires 'size': 'fn get size(self: Self) -> T' and 'size: T'
  write one requirement, so write it once (proposal 22, Rule 1).
  ```
- **Assessment:** agree. Leftovers: §8.2 (line 43) states the field form is the getter requirement
  but not that writing it twice in any spelling is an error; and the message cites "proposal 22,
  Rule 1" rather than §8.2.
- **Work:** spec sentence + message citation, S. **Group:** spec hygiene.

### Qp6-1 · §19.1 prelude · Taking the value out of a `Result`
- **Status:** open; `decisions.md` § "Qp6-1's debt … becomes a todo proposal". Copies remain:
  `strings.ista:144`, `decimal.ista:40,305`, `time.ista:349`, plus `/std/testing` `assertOk` and four
  ch17 programs' `unwrap`.
- **Today** — a trap:
  ```
  const n = Int.parse("12")!
  → warning 5406: '!' does nothing here: Result<Int, Error> is never none.   (n is the Result)
  ```
- **Rec.:** (a) `!` unwraps a `Result`, panicking with its error's message.
- **Assessment:** agree, though the file's peer claim is loose: Kotlin `!!`, Swift `!`, TS `!` are
  nullable-only; Rust uses `.unwrap()` on both, Swift `try!`/`Result.get()`, Kotlin `getOrThrow()`.
  The stronger argument is internal: Istalang's `?` already works on both (Rust's symmetry), so `!`
  pairing with it is least surprise, and today's `!` on a `Result` silently does nothing. Panic text:
  the error's message (code in the trace). `assertOk` goes (§18 edit).
- **Work:** spec §10.4/§12/§18 + checker (`!` sugar, `access/optionals.ts`) + lowering + std cleanup
  (4 copies, `assertOk`, 4 ch17 programs), M. Tests: ch10/ch12 conformance.
- **Group:** with Q141 (`!`'s redundancy decided twice — same code).

## Grouping suggestions

1. **Spec-only std statements** (one phase, docs only, S each): Qp3i-16, 17 (panic = instance's),
   18, 19 (+ json message, B851 nearby), 20, 22. The three "live code" ones (18, 20, 22) share one
   §19.2 paragraph or column.
2. **Spec hygiene / closures** (docs + a test or two): Qp2-1, Qp3a-1, Qp3f-1, Qp3i-21 (+ drift
   test), Qp4d-2 (sentence + message). Close Qp3d-1 outright.
3. **Escape words** — fold Qp3c-1 into kit-checker-gaps W3 (`unseenGiven`, one rule for function
   values and requirements).
4. **Cycle rule / futures' holds** (checker lifetimes, M): Qp3c-2 + Qp3c-3; consider F39 and B87
   alongside.
5. **Select disposal** (lowering/runtime, M): Qp4a-1 → B900; adjacent B651/Qp3e-1.
6. **Type-match unreachable cases** (checker, S/M): Qp4d-1 + Qp3f-1's spec wording.
7. **Language feature** (human decision first, M): Qp6-1 with Q141.
