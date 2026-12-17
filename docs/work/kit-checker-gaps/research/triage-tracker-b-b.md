---
description: raw triage of tracker.md "Behaviour and correctness (B)" rows B257 to the end (38 rows) against main f768a0405 — status with repros, root-cause sketch, fix shape, size, spec questions, related items and grouping by subsystem; read when planning phases that close open B items
status: active
last_updated: 2026-12-17
---
# Triage · tracker B rows B257 … B908

Main at `f768a0405`, CLI `dist/cli/main.js` built from it. Repros live in
`/private/tmp/claude-501/s/347412794989/scratchpad/tb/<id>/` (scratch; each a `main.ista` or `a.test.ista`),
run with `node <cli> check|run|test|fmt` from that directory. No row has a fix commit
(`git log --all --grep` per id finds only the filing commits).

Legend: **open** = reproduced (or the code path shown) today; **fixed** = no longer reproduces;
**can't tell** = not observable with a cheap probe. Size S/M/L.

## Checker: exhaustiveness, patterns, any types

### B257 · open part: literals `true`/`false` don't cover `Bool`
- Category: language (checker). **Open.**
- Repro: `fn open<T>(x: T)` with `case true` / `case false` / `case Bool` → nothing; the same over
  `Int | Bool` → `warning 5401` at `case Bool`.
- Cause: open-part coverage keys by literal, never folds a full literal set into its base (twin of B166,
  which is the other direction). Sound, imprecise.
- Fix: in the open-part remainder, a complete literal set of a finite base (`Bool`, a literal union) counts
  as that base. S. No spec decision (§11.3 already asks for it).
- Related: B166 (same mechanism), B261, B700 (pattern reachability), P1d (any types) in design.md is the
  same `types/algebra` area but no overlap in rule.

### B261 · `case any(Takes<T>)` on a subject with no `take` is not ruled out
- Category: language (checker). **Open.**
- Repro: `trait Takes<T> { fn take(self: Self) -> T }`, `struct Plain`; `fn f<T>(x: Plain | String)` with
  `case any(Takes<T>)` → nothing; with `Takes<Int>` → `warning 5422`.
- Cause (per row, unchanged): `membership` answers pending when an `any` target's traits hold an unknown
  type (B172's fix). Needs an existential trait check (`meetsEach` with open trait arguments).
- Fix: at the `membership` seam, "no" when the type lacks a required function for every `T`. S–M.
- Related: B172 (the fix that caused it), B257, P1d (`any` types).

### B700 · generic alias in a pattern on a union subject: 5422 instead of 5416
- Category: language (checker). **Open.**
- Repro (test/conformance/11-…/03-patterns/invalid-generic-alias-on-union.ista):
  `main.ista:9:10: warning 5422: No value reaches this case…` — no 5416.
- Cause: on a union subject, member selection (`patterns/walk/selecting/downcasts.ts` handles
  `genericAlias`) rules the case out before `taking/parts.ts:86` reports `genericAliasPattern`.
- Fix: report 5416 in the one place a pattern's named type is resolved, before selection by member. S.
- Related: B257, B261 (pattern reachability).

### B902 · type `match` case `infer` part `and` fixed part matches nothing
- Category: language (checker). **Open.**
- Repro (08-…/05-type-conditions/infer-beside-fixed-and.ista): `error 5001: Expected Q<Box<Int>>, found Int.`
- Cause: likely `and` in a type-match case binds `infer` variables only when both parts bind, or the
  fixed part's match drops the other's bindings. Root-cause first (`resolution/type-matches`).
- Fix: an `and` case matches when each part matches, bindings unioned. M.
- Related: B259 (type-match reduction), §4.6.

## Checker: inference, settling, lambdas

### B260 · callee with inferred result and an error body: lambda argument fails to fit
- Category: language (checker). **Open.**
- Repro: `fn each(visit: fn(&Int) -> Unit):` / `  pass` and `each(fn(m): bump(&m))` →
  `4000 'pass' is not declared` + spurious `5001: Expected fn(&Int) -> Unit, found sendable fn(?) -> ?`;
  with `return` clean.
- Cause: the callee's inferred result is the error type, and the call is then handled as erroneous: the
  lambda is checked with no expected parameter types (`m` error) and its misfit still reported.
- Fix: an error in the callee's inferred result must not withdraw its declared parameters from the
  lambda's expected type; or suppress the misfit of an argument whose type carries error. S.
- Related: P1c I5 (`reportUnchosen`, messages printing open types), B905.

### B905 · local declared inside a call argument: false 5100
- Category: language (checker). **Open.**
- Repro: `id(if c: { let ys = []; ys.push("a"); ys[0] } else: "b")` → `error 5100: Can't infer 'T' for 'id'`;
  the same through `const v = …; id(v)` is clean.
- Cause: the local's open element variable belongs to the locals' system while the call's constraint scope
  is open; `id`'s `T` settles before the local's uses are handed back (refused-bounds
  research/settle-now-ownership.md §1–§2).
- Fix: a local declared inside an argument settles its variables in the argument's scope before the
  call's scope reads them (one "settle now" home, see B908). S–M.
- Related: B906, B908 (same mirrored-state root), P1c I1/I2 (settling).

### B906 · receiver whose head needs settling alone (`id(Bag{label: "x"}).put([1])`)
- Category: language (checker). **Open (changed).**
- Repro: `fn viaId() -> Bag<Int>: id(Bag{label: "x"}).put([1])` → `error 5100: Can't infer 'T' for 'Bag'`;
  the plain call `put(id(Bag{label: "x"}), [1])` and `Bag{label: "x"}.put([1])` are clean. The row's 5214
  is gone since refused-bounds P3 (receiver joining); a double standard between a method call and its plain
  call remains (§6.2).
- Cause: settling `T'` of `id` needs `Bag`'s `T2'` fixed first (`settledBefore`), which nothing bounds yet.
- Fix: settle only the receiver's head (nominal) when member lookup needs it, leaving its arguments open. S–M.
- Related: B905, B908, P1c.

### B907 · lambda mark taken from the open expected mark
- Category: language (checker). **Open.**
- Repro: `struct Box<T, M: Persistence> { f: Fn<(), T, M> }`, `M fn box<…>(esc f: Fn<(), T, M>)`,
  `K fn run<T, K in Persistence>(b: Box<T, K>, x: Int)`; `live fn a() -> Int: run(box { l() }, 1)` →
  `5613 'run' runs in one of the two kinds…`; `box { l() }(1)` the same via `op_call`.
- Cause: the block lambda is judged `sendable fn() -> Int` from the open expected `M'`, not from calling
  live `l`, so `M'` settles `Never` (refused-bounds research/q246-try-catch.md §1 side note).
- Fix: a lambda's mark is inferred from its body's calls first (as a declared function's is), then fitted
  to the expected mark. S–M.
- Related: B260 (lambda typing), P1c.

### B908 · one conflicting local use: 5100 or 5310 by route; `handTo` ignores `into.add`
- Category: language (checker). **Partly fixed.**
- Repros (settle-now-ownership.md §1 table): `ints(&xs); h(1, &xs, none)` now `5310` (was 5100);
  `xs.push(1); const k = xs[0] + 1; h(k, &xs, none)` now `5310`. New split: `xs.push(1); h(xs[0] + 1,
  &xs, none)` gives `error 5300: An empty '[]' needs an expected type` where its twin gives 5310.
- Code: `BoundStore.handTo` (`types/inference/system/bounding/bounds/index.ts:200`) still drops
  `into.add`'s result, so a refused bound handed across is lost unnoted.
- Fix: `handTo` returns/notes refused bounds as conflicting uses; one "settle now" for locals and scopes. S–M.
- Related: B905, B906 (mirrored locals/scope state), P1c I1/I2.

### B450 · literal type in an invariant part widens in a join
- Category: language (checker) **+ spec decision.** **Open.**
- Repro (04-types/03-literal-types/invalid-invariant-widening.ista): `if c: [k1: 1] else: [k2: 2]` checks
  clean (spec §4.3 says error).
- Cause: `types/parts/widening.ts` origin **built** ("a value just built from literals of items …
  joined, at invariant parts too") contradicts §4.3 "An invariant part … widens in no join … is an
  error". B147 was closed as fixed by this very rule.
- **Spec question:** may a freshly built collection literal widen its invariant parts in a join? Recommend
  **yes** (change §4.3): the value is fresh, no alias can see it at the narrower type, so it is sound, and
  users expect `Map<String, Int>` (TypeScript's array/object literals widen the same way). That closes B450
  by deleting the known-bug file's expectation and keeps the code.
- Related: B701 (agreeing values / join), B147 (closed).

### B701 · tuples differing by `None` parts don't agree
- Category: language (checker). **Open.**
- Repro: `const pairs = [(1, 20), (none, none)]` → `error 5301: … expected (Int, Int), found (None, None).`
  `[1, none]` agrees on `Int?`; with an expected `Array<(Int?, Int?)>` clean.
- Cause: the join (`types/fitting/join.ts` `joinOf`) doesn't join tuples elementwise (or doesn't optional-join
  inside a part), so the first element's type stands as the expected.
- Fix: join tuple elements pointwise with the same optional rule as scalars (§4.2 join). S.
- Related: B450 (same §4.3 rule), joining.

### B702 · checker records a mistake it never reports; lowering throws
- Category: language (checker/lowering). **Open.**
- Repro: `fn empty() -> Int: take(id(([])))` checks clean; `run` → `Unreachable: A Identifier at 1 of module
  /pkg/main, which checking found a mistake in, is lowered.` (`lowering/flow/operations.js`).
- Cause: a postponed empty literal inside parentheses isn't reached by the expected type of the generic
  call chain; its node is marked mistaken, the diagnostic dropped (probably a parenthesized-expression
  pass-through missing in the postponed-literal path).
- Fix: parentheses are transparent to postponement (one rule with unparenthesized), so it takes `T`; or
  report 5300. M (root-cause first).
- Related: B905 (postponed/locals settling), P1c I1 (placeholders).

### B600 · update copy of a type parameter under a shape: 5212
- Category: language (checker). **Open.**
- Repro (08-…/06-shapes/update-copy.ista): `struct{...s, x: 5}` for `S: { x: exactly Int }` →
  `5212: S is not a struct, so it can't be taken apart by field.` (both functions).
- Cause: spread in a struct literal accepts struct types only; a shape-constrained parameter is not read
  through its shape.
- Fix: spread reads a shape's fields as `S["x"]` (§8.6), the write rule then giving 5840 under `x: Int`. M.
- Related: B170 (meets/shapes field reads), §8.6.

### B259 · `ReductionRequirements` loses requirements through recursive generic functions
- Category: language (checker). **Open (confirmed by repro).**
- Repro: `type Me<T> = match T: case Int: Me<T> / case _: T`; a generic function writing `Array<Me<T>>`
  gives `5106` at `direct(1)`; the same written inside a self-recursive (`rec`) or mutually recursive
  (`g`/`h`) generic function gives nothing at `rec(1, 0)`, `g(1, 0)` or `h(1, 0)`.
- Cause: `noted-checks/reduction-requirements.ts` table has `cyclic: { standIn: () => [] }`, and the
  function's entry answers `[]` to callers in its cycle (even itself), closing over its own set rather than
  the shared `calleeClosure` (`rules/reach/callee-closure.ts`).
- Fix: generalise `calleeClosure` over keys and edges, and build reduction requirements on it (tracker). M.
- Related: B902 (type match), `calleeClosure` users: reach, expansion, any-entries.

### B262 · field loop's others pass over a meet of open records
- Category: language (checker). **Fixed / not reproduced.**
- Probes: `S: { [_]: Shows }, T: { [_]: Shows }`, `for K in keyof(S & T): needs(v[K])` clean;
  `[_]: Int` on both, `const i: Int = v[K]` clean; `const i: Bool = v[K]` → `5001 … found (S & T)[K]`.
  So the others pass's `(S & T)[K]` meets each part's `[_]` entry. P4b's equivalence sets (3951a3c77) also
  "did not re-find" it.
- Action: close; optionally add a conformance case (`loops-over-meets.ista`) pinning `needs(v[K])`.

## Checker: lifetimes, copies, marks, testing rules

### B258 · write's holder both named and unnamed: lift keeps only the named pair
- Category: language (checker, lifetimes). **Can't tell (code path present).**
- Code: `analysis/callers/inputs.ts:185-186` `liftedPairs` keeps only holders that `names` the write when
  any does, dropping the "reaches" (share) holder through the unnamed branch.
- Probes: `fn wBoth(s: Cell, c: Bool, x: Node): const p = if c: s->a else: bOf(s); p->next = x` called
  with `nb` where `s = new Cell{a: na, b: nb}` → `5721` — but the control `wNamedA` (`p = s->a`) also gives
  5721 for the same call, so the caller over-approximates and the lost pair is masked.
- Fix: keep the share pair of non-naming holders when the naming set doesn't cover every branch
  (`closest = named ∪ reaching-only-on-other-branch`). S. Low priority while callers are coarse.
- Related: B86 (each alone), P1a (lifetimes words, same folder, different rule).

### B500 · `mut` parameter changed by callee: no copy demand at the caller
- Category: language (checker, visible copies). **Open.**
- Repro (06-…/invalid-mut-parameter-copies.ista): checks clean (the `#~?^ 5230` expectations unmet); a test
  build panics at the write ("A write copied an array another holder shares").
- Cause: the second-holder rule (5230, `rules/copies`) doesn't treat a `mut` parameter the callee writes as
  a copy cause at the call (nor through a captured `mut` parameter, nor a `mut` default reading another
  parameter).
- Fix: a call passing a still-read variable to a written `mut` parameter is a second holder → 5230 there. M.
- Related: B901 (same 5230 rule, mark split), B903 (runtime copy-cause tracking), proposal 25B rules 2/3.

### B901 · 5230 answers one body two ways by its mark
- Category: language (checker, visible copies). **Open.**
- Repro (06-…/invalid-kept-trait-objects.ista): unmarked `keeps(held)` → `error 5230` at `held`; the same
  body in an `ista async fn` is clean; `Array<Int>` clean in both.
- Cause: the "code running meanwhile may copy" condition is judged by the enclosing mark, and for
  `any(Named)` (may hold a handle) only in the unmarked case.
- **Spec question (implicit):** does keeping a still-read value in a new shared struct need a `clone`?
  Row's reading of §6.1/§7.2: no. Recommend: no, in every mark (a copy on change already keeps both
  holders apart); the rule then only differs by what writes, not by mark.
- Fix: drop the mark dependence; one rule for every function. S–M.
- Related: B500, B903.

### B650 · data rule judges `op_index` at a plain index assignment
- Category: language (checker). **Open.**
- Repro (09-marks/…/invalid-index-assignment-calls.ista): `h[1] = 2` with both live → two 5607 (one naming
  `op_index`); with only `op_index` live → `5607 … 'op_index' is live`.
- Cause: the assignment target's indexing is resolved as a read and recorded (`callsMadeWith` sees the
  `op_index` call the target's resolution made), though `resolution/calls/places.ts` says an assignment
  ending at an element calls `op_setIndex` alone.
- Fix: the target of `x[k] = v` records no `op_index` call (only `x[k] op= v` and deeper places do). S.
- Related: C2 in design.md (`callsMadeWith` consumers: `data-kinds.ts` is one) — same seam; coordinate.

### B804 · mock replacement writing a test module's handle refused in a project
- Category: language (checker, testing). **Open.**
- Repro: `invalid-mock-own-handles.test.ista` copied as `a.test.ista` → `error 5187: A replacement for 'read'
  may do no more …`.
- Cause: `rules/testing/mock-fits.ts:212` `isTestHandle` uses `isTestModulePath(String(declaring))`; project
  ids drop `.ista`.
- Fix: use the module's `isTest` (`compiler/program/modules.ts` `isTestModule`, through the checker's
  inputs seam). S (easy).
- Related: the test-module keying debt filed with it (f96504306).

## Runtime and stdlib

### B301 · crash mode: mocked call from a started instance throws in `settleTogether`
- Category: language (runtime). **Open (reproduced from the CLI).**
- Repro: `a.test.ista` with `mockedGreeting` (functions.test.ista) wrapped in
  `spawnCrashingEveryAwait(mockedGreeting)` → `TypeError: Cannot read properties of undefined (reading
  'splice')` at `Settler.settleTogether` (`runtime/run/executions/settling.ts`); unwrapped passes.
- Cause: a settled future re-read on re-run has no listeners list; the re-run segment settles it again.
- Fix: settling is idempotent on an already-settled future restored from a snapshot (or listeners are
  restored). M.
- Related: B803, B805 (crash-mode re-runs), §18.

### B803 · crash mode: a panicked context answers a later call
- Category: language (runtime). **Open per opt-out marker; not reproduced here.**
- `context-after-panic.ista` runs right without the mode (`["no refunds","no refunds","42"]`); its
  `#@ modes: -crashEveryAwait (B803 …)` stays. Contexts are live-only, so no CLI test can put them in crash
  mode (`ista async fn` can't await `rt.call` → 5608); repro needs the sweep with the opt-out removed.
- Cause guess: a context's panicked state isn't part of what a re-run restores. M.
- Related: B301, B805.

### B805 · crash mode: what a mock answers another instance is lost
- Category: language (runtime/testing). **Open (reproduced).**
- Repro: `a.test.ista`: `everywhere` mocks extern `charge`, spawns `parent` (which spawns `child`);
  plain → `[(5,), (7,)]`; `spawnCrashingEveryAwait(everywhere)` → `expected … [[5],[7]], found … []`.
- Cause: replacement calls arriving from other instances are not part of the holder's re-run state (§14:
  a re-run takes what arrived as the first run did).
- Fix: record mock arrivals with the segment's arrivals, so a re-run replays them. M.
- Related: B301, B803.

### B651 · a losing `select` receive found ready consumes the message
- Category: language (runtime) **+ spec decision (Qp3e-1).** **Open.**
- Repro: `many-receivers.test.ista` via `ista test` → `1 failing as marked` (B651).
- **Spec question Qp3e-1** (spec-questions.md:52, §15.4 "a pending take is dropped without consuming"):
  does a losing case's take that could complete at once consume? Recommend **not consumed** (Go, CML,
  kotlinx `select`): a take evaluated as a case only resolves; the value is taken for the winner only.
- Fix: inbox/slot `take` under `select` becomes "resolve, then take on win". M.
- Related: B900 (select losers/winners holdings), §15.3–15.4.

### B900 · `select` winner's call argument released at function end
- Category: language (runtime/lowering) **+ spec decision (Qp4a-1).** **Open.**
- Repro: `winner-argument-disposal.ista` → `["held:0","held:1"]` (spec-outcome `["held:1","held:1"]`).
- **Spec question Qp4a-1** (spec-questions.md:503): is a winning case's call argument one of the case's
  holdings? Recommend **(a)**: the argument is the call's, released when the call ends, as when awaited.
- Fix: lowering of a `select` case call hands its arguments to the call (as an await does), not to the
  case's holdings kept to the block's end. M.
- Related: B651, §15.4, §16; grid `schedules`.

### B550 · dropped resolver panic names no one
- Category: language (runtime). **Open.**
- Repro (dropped-resolver.ista): `panic: A resolver was let go of unresolved…` with trace
  `/std/prelude._released` ← `dispose` ← `_main`; never names `Forgets`' `onAwait`. Host externs' are named
  (`host-resolvers.test.ts`).
- Fix: a resolver handed to an `onAwait` carries the function it was handed to; `_released` names it. S.
- Related: host-resolvers naming (the one rule to reuse).

### B800 · outcome counted at twice its depth
- Category: language (runtime/persistence). **Open.**
- Repro: `persisted-depth.test.ista` → `1 failing as marked` (B800).
- Code: `runtime/host/instances/snapshot/write.ts:150` checks `depthOf(value)` of what it writes; an
  outcome is likely written nested in a carrier that holds it twice (or measured on a wrapper and again on
  its part). Root-cause first.
- Fix: measure the outcome value itself, once. M (root unknown).
- Related: §14 depth, `definition/values/depth.ts`.

### B903 · part a native gives back loses its `clone` cause
- Category: language (runtime + checker). **Open.**
- Repro: `rest-clones.test.ista` → `1 failing as marked` plus `warning 5233: This clone counts for nothing`
  at `clone(tail)` (checker side of the same bug).
- Fix: natives returning a part of a cloned value keep the clone cause (runtime `holders/native-parts`);
  the checker counts a rest/pop as a share so the clone counts. M.
- Related: B500, B901 (25B rule 2), B268.

### B268 · host stack exhaustion inside a runtime helper
- Category: language (runtime/definition). **Open (by code).**
- Code: `definition/instructions/effects.ts` marks `copy`, `tuple`, `struct`, … `mayPanic: false`, while
  `runtime/natives/panic.ts` turns `RangeError: Maximum call stack size exceeded` into a panic anywhere.
- Fix: check depth before compiled code nears the host stack limit (one guard at calls), so helpers never
  run out mid-line. M. Not cheaply observable.
- Related: B903, B800 (depth), B400 (V8 limits).

### B850 · `json.parse` accepts a key named twice with equal values
- Category: language (stdlib). **Open.**
- Repro: `json.parse<Json>("{\"a\":1,\"a\":1}")` → `Ok` (`"ok"` printed).
- Cause: lossless-json (`definition/formats/codec.ts`) throws only on differing duplicates.
- Fix: detect duplicate keys in the reader (a reviver/parse hook) and refuse; update json-values.ts
  banner. S.
- Related: B851 (same reader), Qp3i-19.

### B851 · whole number with fraction/exponent loses digits
- Category: language (stdlib). **Open.**
- Repro: `json.parse<Int>("12345678901234567890.0")` → `12345678901234567168`.
- Cause: `codec.ts:131` `decodeNumber` uses `Number(text)` unless `integerSyntax` matches.
- Fix: for a number whose decimal value is whole, compute it exactly from its digits/exponent as a
  BigInt. S.
- Related: B850, spec question Qp3i-19 (beyond-Float numbers, `-0`).

## Codegen, definition, tooling, test infra

### B400 · ~500+ awaits in one expression aborts Node (V8 arm64)
- Category: language (codegen). **Open.**
- Repro: 600 `ista async fn valueN`, `_main` with `[await value0(), …, await value599()]` → `# Fatal error …
  Check failed: is_int26(x).` (Node 26.9.0, arm64).
- Fix: split large function bodies or emit resume points so no jump spans >±64 MB of baseline code
  (`codegen/emit.ts`). M.
- Related: combination engine caps (test/conformance/combinations/generated.ts:94).

### B263 · validation doesn't hold `callee.dictionary` to the entry being shared
- Category: language (definition). **Open (by code).**
- Code: `definition/validation/index.ts` and `references.ts` check that an instance reference's index
  exists (`instanceAt`) but never that an `entry` reference names an unshared function and an `instance`
  one a shared function.
- Fix: one check beside `dictionaryIssues`. S.
- Related: bundle-shrink P4 (`run/externs.ts` per-instance closure argument).

### B264 · run tables embedded as a JS literal (start parse cost)
- Category: codegen (performance). **Open by design.** Banners already say the engine parses them
  (`definition/tables/run-tables.ts:15-17`); only the perf trade-off remains.
- Action: move to the P section or close until start latency is a target. S if done.

### B267 · `ista check` inside `src/stdlib` loads std sources twice
- Category: tooling/CLI. **Open.**
- Repro: `cd src/stdlib && ista check` → `429 errors, 43 warnings` (4008 "already a prelude name", 5101,
  5001 …).
- Fix: the project loader (`project/project.ts`) recognises a file that is a std source and loads it as std
  only. S–M. Low value (std is checked by `std-modules.test.ts`).

### B269 · herd worktree's FormBuilder runs the main checkout's `dist`
- Category: test infra/tooling. **Open.**
- Evidence: worktree `.work/kit-checker-gaps/node_modules/` is empty; main's `node_modules/istalang` →
  `..` (the main checkout). FormBuilder's `"istalang": "file:../.."` resolves by walking up to it.
- Fix: worktree setup gives the worktree its own install (or a `node_modules` whose `istalang` links to
  the worktree root). M; tooling outside the language.

### B300 · formatter places end-of-line comments by line breaks
- Category: tooling (formatter). **Open (first half); second half not reproduced.**
- Repro: `struct Cell { pair: (Int,\n  Cell) }  # c` → `struct Cell:\n  pair: (Int, Cell) # c` (block form,
  comment moved to the field); the one-line form stays one line. `fn main():\n  _ = 1  # end` formats to
  `fn main(): _ = 1 # end` and is then stable (not re-found).
- Fix: comment placement (`formatter/comments/comment-placement.ts`) anchors a trailing comment to the
  node ending on its line regardless of breaks inside. M (low priority).

### B904 · stray `{ … }` after a one-line body changes header entities on edits
- Category: editor/LSP (parser recovery, incremental binding). **Can't tell cheaply; no fix commit.**
- Latent: `binder/entities/index.test.ts` passes on main only because no corpus file holds such a body.
  Probe of the parse shows both `f` and `g` bodies recorded, spans in anchored segments (not decoded).
- Fix: parser recovery keeps the trailing `{ … }` inside the body's span (or in an error node of it). S.
- Related: trailing-block-heads.

## Overlaps

- design.md P1c (inference: placeholders, settling, overloaded values, 5100/5507 messages): B905, B906,
  B908 share its settling code (`settling/settle.ts`, bounds, locals/scope ownership); B260 and B907 share
  lambda/expected-type fitting. Neither duplicates an I-item; bundle beside P1c or right after it.
- design.md P1b C2 (`callsMadeWith` consumers, `data-kinds.ts`): B650 touches the same seam.
- design.md P1d (any types): B261 (`any(Takes<T>)` membership) is in the same `any` reading area.
- design.md P1a (lifetimes words): B258 is in `rules/lifetimes` but a different rule (cycle lifting).
- spec-questions.md: Qp3e-1 → B651; Qp4a-1 → B900; Qp3i-19 → B851 (adjacent). B450 needs a new §4.3
  decision (recommend: change spec to match the "built" widening).
