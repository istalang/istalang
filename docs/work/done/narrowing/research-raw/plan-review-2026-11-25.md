---
description: raw plan review of P19 by p19-dizo (Antigravity reviewer), 2026-11-25 — read for the evidence behind the 2026-11-26 design changes
status: archived
last_updated: 2026-11-26
---

REVIEW: plan (proposal 19 — narrowing)
VERDICT: request changes

Note: Treat this review as a second witness and set of engineering ideas, not authoritative instructions. Validate each finding against the codebase and proposal goals on your own and make your own decision.

---

## QUALITY — must fix (ranked most severe first)

### 1. Pull-based ancestor walking (`factsAt(use, pass)`) + 4-key caching solves an already-solved problem and breaks on desugared core trees
- **Principles:** Contain complexity, DRY, No double standards, Single source of truth
- **Docs & sections:** `docs/work/done/narrowing/design.md` §"Fact contract" & §"Computing facts at a use"; `docs/proposals/done/19-narrowing.md` §"Implementation notes" (#2); `docs/work/done/narrowing/research.md` §"Mechanism at the original baseline"
- **What is wrong:**
  1. `design.md` specifies a pull-based `factsAt(use, pass) -> Region` that walks enclosing syntax regions and preceding exits on demand, backed by a 4-key cache `(checked snapshot, occurrence, pass, incoming facts)` plus rollback recomputation for speculative reads.
  2. **Breaks on desugared core trees:** `ChainedComparison` (`none != n < 3`) desugars in `src/compiler/checker/desugaring/chained-comparisons.ts:32-87` into `{ const $1 = n; none != $1 and $1 < 3 }` using synthesized nodes that do **not** exist in the module's `SyntaxTree` (`parentOf(tree, node)` is `undefined`), and the comparison tests synthesized `$1`, not `n`. Ancestor walking cannot climb out of `$1 < 3`, and walking from `n + 1` in the `if` body sees a test on `$1`, not `n`.
  3. **Circular dependency:** Determining whether a preceding statement exits normally (`Never`), whether a branch was ruled out, or whether `a.b` is a stored field vs getter requires checker results already computed in forward order.
  4. **Premise is stale in this codebase:** The original objection to forward propagation (*"postponed lambdas are checked after their branch"*) is already solved by `BodyChecker.here()` (`src/compiler/checker/wiring/body/body-checker/index.ts:134-138`), which snapshots and restores lexical stacks (`functions.frames`, `sugars.here()`) for every postponed expression (`wiring/body/body-scopes.ts:208`), `whenSolved`, and `whenSettled` callback. Moreover, `BodyChecker` is already created per body/revision and isolated per field-loop pass via `PassTable`, and call overload probing checks arguments once before `resolveCall` (`constructs/expressions/calls.ts:105-110`) — there is no speculative re-checking of reads and no global snapshot cache.
- **Concrete failure scenario:**
  - `if none != n < 3: n + 1`: `chained-comparisons.ts:81` creates `const $1 = n`. During checking, `$1 < 3` has no parent in `SyntaxTree`, so `factsAt($1)` fails to see `none != $1`; in `n + 1`, the condition narrowed `$1` instead of `n`, so `n + 1` still fails with error 5016.
  - Nested boolean diamonds force a custom 4-key cache and perf optimization gate (`phases.md:30`) solely to compensate for pull-based re-traversal.
- **Recommended fix:**
  - Track the current immutable `Region` value in a `BodyContext` narrowing unit (in `src/compiler/checker/rules/narrowing/`, wired in `wiring/body/` — already allowed by `.dependency-cruiser.mjs:165,235-240` with zero new cruiser layers) and capture/restore that single immutable reference inside `BodyChecker.here()`.
  - Flow it forward through `checkIf`, `checkBinary` (`and`/`or`), `checkUnary` (`not`), `checkBlock`, `checkWhile`, `checkMatch`, and `checkComprehension`. Reads become O(1), boolean diamonds become O(N) by construction, field-loop passes and postponed/block lambdas work automatically, and the 4-key cache + rollback logic disappear entirely.
  - For `ChainedComparison` (`heldConstant`), record a lightweight alias from synthesized `$1` to the stable path of `n` (and settle explicitly whether `none != f() < 3` narrows `$1` inside `< 3`).

### 2. Unspecified parallel contract and overlapping subsystem surface for `N2b ∥ N2c` (plus misplaced N2a/N2c items)
- **Principles:** Stable dependencies, Cohesion by feature, Minimal blast radius (and concurrent-plan contract rules)
- **Docs & sections:** `docs/work/done/narrowing/plan.md` (table & waves); `docs/work/done/narrowing/design.md` §"Fact contract"; `docs/work/done/narrowing/phases.md` (N2a, N2b, N2c, §"Integration and verification")
- **What is wrong:**
  1. `plan.md` forks `N2b ∥ N2c` in Wave 3 without specifying the shared contract in the plan — deferring to *"N2a pins the exact interface before N2b and N2c fork"* and *"pin ... who reports impossible-subject versus prior-case coverage diagnostics"* (`phases.md:26`). There are no concrete TypeScript interfaces/signatures (`Region`, `PathStep`, `Evidence`, `BodyFacts`/`FactSlots` additions), no per-file ownership table, no stubbing guidance, and no stated path for mid-flight contract changes.
  2. **N2b and N2c need the same subsystem and files to the same depth:**
     - N2c changes fact keys from plain names to stored paths (`a.b.c`, `t.0`), reshaping `Region`, `assume`, and `join` while N2b builds every remaining region producer (`match` subjects, loops, early exits, guards, filters).
     - Both edit `constructs/expressions/control/match.ts` (N2b: `match` subject & guard narrowing; N2c: 5422 vs 5401 on narrowed subjects), `constructs/expressions/control/control.ts` (N2b: exiting `else` fallthrough; N2c: 5421 + final-`elif` `else:` hint), and `operators/decided-conditions.ts`.
  3. **Misplaced deliverables & overloaded N2a:** N2a packs 7 distinct deliverables (including the completely undesigned `let` widening + literal-exclusion dropping), while two plain-name/`is not` items sit in N2c: *"Module constants narrow"* (plain name read in `names.ts` / `FlowBuilder.named`) and *"P6's constant error winning over `is not` for `x is not limit`"* (`is not` binding refusal, owned by N2a).
- **Concrete failure scenario:**
  - N2b implements `match x:` subject narrowing in `match.ts` against N2a's plain-name `Region` while N2c changes `Region` keys to paths and edits `match.ts` for 5422/5401 and `control.ts` for 5421/`else:`. Both partitions invent incompatible `Region` and diagnostic hooks, collide on 4 shared files, and neither can verify `match s.x: case None: ...` (5422) until merge.
- **Recommended fix:**
  - Define the exact `PathStep` (`{ kind: 'field'; name: string } | { kind: 'tuple'; index: number }` — no string/number punning for `"0"` vs `0`), `Region`, `BodyFacts`, and `FieldRead` signatures in `design.md` before approval, and build `Region` path-keyed once in N2a.
  - Move module constants and `x is not limit` precedence into N2a — and put "`is not` binds nothing" in the binder (`binder/constructs/patterns.ts` + `binder/link/`) right beside P6's 4025/4022 so pattern-binding legality has one home and 4025 precedence is a 2-line check.
  - Re-slice Waves 2–3 along genuinely disjoint seams: pull `let` widening + literal-exclusion dropping out of N2a into its own phase (`N2d` touching `variables.ts`/`open-locals.ts`/`widening.ts`, which CAN run in parallel with regions/paths!), and either keep regions+paths+decided-diagnostics sequential or split strictly by file ownership (e.g. N2b owns all control-flow regions + `match.ts`/`control.ts`/`decided-conditions.ts`; N2c owns only path extraction/reads in `member-access.ts`/`tuples.ts`/`flow/build/` against the already path-keyed `Region`).

### 3. Un-annotated `let y = x` widening and dropping literal exclusions (`[n]` -> `Array<Int>`) are omitted from `design.md` and collide with `OpenLocals` and `widening.ts`
- **Principles:** Fix cause, not symptom; No double standards; Step back
- **Docs & sections:** `docs/proposals/done/19-narrowing.md` §"Rules" #2 ("A narrowed type flowing into inference"); `docs/work/done/narrowing/decisions.md` §"Settled 2026-11-25"; `docs/work/done/narrowing/phases.md` (N2a); `docs/work/done/narrowing/design.md` (entirely absent)
- **What is wrong:**
  1. `design.md` contains zero design for `let y = x` widening up to `x`'s declared type or dropping literal exclusions in inferred destinations, despite both being N2a acceptance items.
  2. **`let y = x` vs `OpenLocals` (`wiring/body/open-locals.ts`) and `joinOf` (`types/fitting/join.ts`):**
     - `VariableScope` (`statements/variables.ts:199-223`) types `y` eagerly before later assignments are visited.
     - If N2a tries to reuse `OpenLocals` naively: (a) when `y + 1` precedes `y = none`, `OpenLocals.settleNow` (`open-locals.ts:136`) fixes `y` to `Int` at `y + 1`, so `y = none` reports 5303 (`localUses`) instead of making `y` an `Int?` *"everywhere"* (`19-narrowing.md:82`, error 5016 on `y + 1`); (b) for `x: Int | String` narrowed to `Int`, `let y = x; y = "s"` fails because `joinOf([Int, String])` (`join.ts:14-15`) never builds unions (only `T?`) and returns `undefined`; (c) if `y` widens to `Int?`, the initializer `x` (checked as narrowed `Int`) must record a fit/wrap into `Int?`, and closures capturing `y` (cell) must see the widened type.
     - Note also: `19-narrowing.md:82` and `decisions.md:91` cite *"as C#'s `var` does"*, which is inaccurate — C# `var y = x` gives `y` declared type `string?` with not-null flow state so `y.Length; y = null` compiles, whereas Istalang does not narrow `let`.
  3. **Dropping literal exclusions vs Proposal 21 (`types/parts/widening.ts:6,74,82-84`):**
     - `widening.ts` explicitly preserves differences (`Int - 0`) across all widening origins, and `agreement.ts:128-132` only widens when `> 1` producer exists (confirmed in `research.md:66`).
     - Neither `19-narrowing.md` nor `design.md` specifies whether dropping literal exclusions applies to **all** `Int - 0` values (changing Proposal 21's shipped behaviour/tests for explicit `fn f(n: Int - 0): [n]`) or only narrowed ones; which inferred sites drop them (`[n]`, `["k": n]`, `Box{v: n}`, `const y = n`, `if c: n else: n`, inferred function return); or the exact predicate for "literal exclusion" (`Int - (0 | 1)`, `(Int, Int) - (0, 0)`, `any(Stringable) - 0` vs `any(Stringable) - Int`, `T - None`).
- **Concrete failure scenario:**
  - `if x != none: let y = x; const a = y + 1; y = none`: undefined whether `y + 1` reports 5016 or `y = none` reports 5303.
  - `if x is Int: let y = x; y = "s"` (for `x: Int | String`): `OpenLocals` + `joinOf` rejects `y = "s"` even though `"s"` is within `x`'s declared type `Int | String`.
  - Dropping differences globally in `widening.ts` breaks Proposal 21 tests; special-casing `ArrayLiteral` alone violates DRY and leaves `MapLiteral` and generic calls inconsistent.
- **Recommended fix:**
  - Add a dedicated section in `design.md` pinning: (a) read-before-write behavior and union upper-bound settling for `let y = x` (reusing `OpenLocals` with a declared-upper-bound `Settling` that uses `unionOf` within `declared`, or an explicit pre-scan of assignments to `y` if read-before-write must report 5016 on `y + 1`), plus fitting `node.initializer` once `y` settles; (b) one named helper in `widening.ts` for stripping literal-only difference members and the exact list of inferred destinations (and whether explicit `Int - 0` shares it).

### 4. Positive/negative pattern evidence duplicates what `WalkedPattern` already computes and leaves nested-pattern narrowing ambiguous
- **Principles:** DRY, Single source of truth, Step back
- **Docs & sections:** `docs/work/done/narrowing/design.md` §"Positive evidence, exclusions and budgets"; `docs/proposals/done/19-narrowing.md` §"Rules" #2 & §"Implementation notes" (#3)
- **What is wrong:**
  - `design.md:31` warns that `surelyOf` yields `Never` for `Rejected(by, ...)`, tuples with tested children, and structs with tested fields (`constructs/patterns/walk/takes.ts:86-90,151-152`), and says *"Apply the same rule to a tuple with a tested child and to an opaque struct with a tested field"* without defining the positive-evidence formula or stating whether nested patterns (`if b is Box{v: Int}:`, `if t is (Int, _):`) narrow child paths (`b.v`, `t.0`) or only the root (`b: Box`, `t: (Int?, String)`).
  - Meanwhile, `walk/index.ts:207-211` **already computes the exact positive type** (`matched.part.type` — what `case P as x:` binds!) for every pattern form (literals, unions, `any`, undecided generics `T & String`, ranges, structs, variants, or-patterns), and `remainingOf` (`exhaustiveness/remaining.ts`) already computes the exact negative type.
- **Concrete failure scenario:**
  - Building a separate "what a pattern selects" function beside `walk/index.ts` creates two rules for `if x is P:` vs `match x: case P as y:`, violating DRY and risking drift on the `if`/`match` equivalence gate. Leaving nested child-path narrowing unspecified makes `if b is Box{v: Int}: b.v + 1` and `else:` after `if b is Box{v: None}:` ambiguous across N2a/N2c.
- **Recommended fix:**
  - Return `matched.part.type` directly on `WalkedPattern` as the single positive-narrowing type (guaranteeing `if`/`match` parity by construction), and use `remainingOf` for negative narrowing. Explicitly state in `design.md` whether nested sub-patterns emit child-path facts or only root facts.

### 5. Variant facts (`N3`) omit `AsPattern` binding facts, call-site member plumbing, collision rules, and interaction with 5421/5422/exhaustiveness
- **Principles:** No double standards, Local reasoning, Contain complexity
- **Docs & sections:** `docs/work/done/narrowing/design.md` §"Fact contract" & §"Reading a narrowed value"; `docs/work/done/narrowing/phases.md` (N3); `docs/proposals/done/19-narrowing.md` Rule 3
- **What is wrong:**
  1. **`case Rejected(...) as r: r.by`** (`19-narrowing.md:32`): `r` is bound by `AsPattern`, never tested by `if`/`match` as a subject. `design.md` never specifies how `AsPattern` (including nested `case Ok(Rejected(...) as r):` and `or`-patterns `case Rejected(by: "a", ...) | Rejected(by: "b", ...) as r:` vs mixed variants) attaches variant facts to the bound variable `r`.
  2. **Method calls on function-typed variant fields & collision rules:** `phases.md` N3 asks to check *"field/method collisions"*, but `design.md` never states the rule (presumably matching structs: `r.by` prefers field over method, `r.by()` reports `fieldOrMethod`, field+getter / field+keyed report `fieldOrGetter` / `keyedOrMember`). Also `membersNamed` (`resolution/choosing/member-meaning.ts:62-75`) and `readReceiver` (`constructs/expressions/callee-reads.ts:69`) take only the receiver's `Type`, not a per-expression variant fact — hooking only `checkMemberAccess` misses `r.cb()` and `callClash`!
  3. **Do surviving tags decide 5421 / 5422 / `match` exhaustiveness?** After `if d is not Approved:` on `Decision = Approved | Rejected(by: String)`, `d` still has type `Decision` (`19-narrowing.md:94`), while `design.md:25` tracks surviving tags. Neither doc states whether `if d is Rejected(...):` warns 5421 (`write else:`) or whether `match d: case Rejected(by): by` passes exhaustiveness / emits 5422 on `case Approved:`.
  4. **Completion plumbing:** `editor/language-service/completion/places/member.ts:204-213` reads `JoinedBody` and calls `checker.lookup.accessibleMembersOf(module, value, access)`. `design.md` doesn't name the `BodyFacts` / `joinedFacts` entry that carries the receiver's proven variant (recorded when `readsNothing` checks `access.target` in `member-access.ts:281`) to `lookup/members.ts`.
- **Concrete failure scenario:**
  - `if d is Rejected(...): d.onReject()` (function-typed variant field) fails with `noMember` because `callee-reads.ts` -> `membersNamed` only inspects `Decision`.
  - `case Rejected(...) as r: r.by` fails because `r` has no condition test in `Region`.
- **Recommended fix:**
  - Pin all four in `design.md`: (a) `WalkedPattern` records single-variant proof per `AsPattern` binding (when every live alternative proves the same variant); (b) add `{ kind: 'variant', on, variant, name, type }` to `FieldRead` (deriving field index by name in lowering, no premature index), thread an optional proven variant into `membersNamed` and `accessibleMembersOf`, and reuse `recordFieldRead` (which gives privacy via `checkFieldName`, hover, and go-to-definition automatically); (c) add a receiver-variant fact to `BodyFacts` + `joinedFacts`; (d) explicitly decide whether surviving tags feed 5421/5422/exhaustiveness.

---

## CORRECTNESS — must fix (downstream crashes, miscompilations & contract ambiguities)

### 6. N1 optional operators on unconstrained `T` (`fn choose<T>(x: T, y: T) -> T: x ?? y`) and provably present values (`5 ?? y`, `5?.f`, `5?`, `5!`) crash lowering and miscompile under parametricity
- **Principles:** Contracts carry semantics; Fix cause, not symptom; DRY
- **Docs & sections:** `docs/proposals/done/19-narrowing.md` Rule 4 & behaviour table; `docs/work/done/narrowing/design.md` (intro & §"Reading a narrowed value"); `docs/work/done/narrowing/phases.md` (N1)
- **What is wrong:**
  1. **Type-checking gap:** `src/compiler/checker/types/fitting/unwrapped.ts:19-30` checks `admitsNone` (not `mayBeNone`), so `unwrapped(T)` returns `undefined`; `docs/spec/10-expressions-and-operators/04-optionals.md:19` currently rejects `??` on bare `T`.
  2. **Lowering crash:** `src/compiler/lowering/values/optionals.ts:66-72` (`optionalType`) throws `unreachable` for any concrete type other than `union`, `any`, or `None`. Instantiating `choose<Int>` (or lowering `5 ?? y`, `5?.f`, or an over-budget non-optional through `presentOr`) crashes lowering.
  3. **Parametricity miscompilation:** `src/compiler/checker/rules/parametricity/flow-uses.ts:128,161` marks `Part.inside` and `BranchTest.present` as opaque (`() => true`). In `fn choose<T>(x: T, y: T) -> T: x ?? y`, `nullishFlow` (`rules/flow/build/control.ts:269`) reads `inside` directly into `result: T` when `fitsAt(node.left)` is empty (`T - None` fits `T` exact), so no `FlowValue` carries `T - None`. `opaqueParametersOf(choose)` will mark `T` opaque and share one `_Opaque` stencil across `choose<Int>` and `choose<Int?>`!
  4. **Double warning on `5!` / narrowed `x!` and unspecified diagnostic code:** `src/compiler/checker/desugaring/unwrap.ts:25` unconditionally emits 5411 (`forceUnwrap`) before checking `node.operand`, and then `??` emits the redundant-optional diagnostic (`research.md:63`). Neither `design.md` nor `phases.md` states which single warning `!` keeps on a provably-present value (5411 claims `!` can panic, which is false on `5!`) or whether 5406 changes severity to warning vs a new code is added.
- **Concrete failure scenario:**
  - Compiling and calling `choose(none as Int?, 5)` and `choose(3, 5)` either crashes `optionalType(Int)` in lowering or shares a single opaque stencil that miscompiles `choose<Int?>`.
  - Checking `5!` emits both 5411 and the redundant-optional warning, failing Rule 4's *"warns once"*.
- **Recommended fix:**
  - In `lowering/values/optionals.ts`, query existing `holdingOf(context, value.type, noneType)` (`lowering/values/members/holdings.ts:46`): when `undefined`, `branchOnPresent` jumps directly to `present` and `insideOptional` returns `read.register` — one rule handles `Int`, `T = Int`, and over-budget non-optionals with zero special cases.
  - In `rules/parametricity/flow-uses.ts`, make `present` and `inside` check `!judge.valueNamed(value)` (for `inside`, checking the `read`'s `from` operand in `operations.read`).
  - Specify the exact Rule 4 warning code (e.g., whether 5406 becomes a warning or a new code is added) and update `unwrap.ts` to inspect `node.operand` (via `sugars.operand`) so `!` on a provably-present value emits only the redundant-optional warning (not 5411).

### 7. Four Flow IR / Lowering bugs on narrowed reads: module constants (`global`), narrowed fields/tuples, dead generic branches (`T & Int` -> `Never`), and value-typed `if/elif/else` decided true
- **Principles:** Contracts carry semantics; DRY; Single source of truth
- **Docs & sections:** `docs/work/done/narrowing/design.md` §"Fact contract" & §"Reading a narrowed value"; `docs/work/done/narrowing/phases.md` (N2a, N2c)
- **What is wrong:**
  1. **Module constants (`global`):** `FlowBuilder.named` (`rules/flow/build/flow-builder.ts:283-294`, `expressions.ts:105-106`) caches a `global`'s `FlowValue` with whatever `body.typeOf(read)` was passed on its first use, and `globalRead` (`lowering/flow/parts.ts:290`) emits its `ConstantForm` (laid out as declared `Int?`) typed as that cached type — corrupting register types if the first read is narrowed, or skipping projection if the first read is un-narrowed!
  2. **Narrowed `MemberAccess` / `TupleElement`:** In `lowering/flow/parts.ts:126-136,179-196`, `stepRead` passes `result = writer.recordedTypeOf(into)` to `readAs` -> `fittedIn`, which only *widens* (e.g., `Int -> Int?` for a meet), never *narrows* (`Int? -> Int`). Emitting a narrowed field/tuple read directly into `temporaryOf(node)` returns an unconverted `Int?` register typed as `Int`.
  3. **Dead generic branch (`T & Int` -> `Never`):** In `fn f<T>(x: T): if x is Int: x + 1`, the generic check leaves the `if` branch live (`isRuledOut` is false) and narrows `x` to `T & Int`. Instantiated at `T = String`, `T & Int` substitutes to `Never`. `lowering/flow/parts.ts:119,155-159` only guards `isPrimitive(value.type, 'Never')` (not `member`), so `outOfUnion(String, Never)` -> `readHeld(String, Never)` returns the **`String`** register where `Never` is expected!
  4. **Value-typed `if/elif/else` decided true (`rules/flow/build/control.ts:51-71`):** For `fn label(s: Status) -> String: if s is "draft": "D" elif s is "sent": "S" else: "x"`, narrowing decides `elif s is "sent"` true and rules out `else`. `ifFlow` still calls `guarded` (creating a live `fails` edge), hits `!isRuledOut(otherwise) === false`, and executes line 69: `builder.compute(given.result, node, { kind: 'constant', form: unitForm })` — writing `Unit` into `given.result: String`!
- **Recommended fix:**
  - Reuse existing `PartStep` `{ kind: 'member', union: from, member: to }` (`outOfUnion` in `lowering/values/members/index.ts:83`) as the **one** narrowing projection for variables, globals, fields, and tuples (also automatically making narrowed generic reads non-opaque in `parametricity/flow-uses.ts:138`!).
  - Always construct `global` `FlowValue`s with `declaredOutsideBodies` (never narrowed `typeOf`), and for any narrowed `Identifier`, `MemberAccess`, or `TupleElement`, read the un-narrowed source type first, then project via `PartStep` `'member'`.
  - Guard `isPrimitive(member, 'Never')` in `lowering/flow/parts.ts` (`stepRead` `'member'`), and in `ifFlow`, when `decidedOf(branch.condition) === true`, evaluate condition + branch body without a live false fallthrough into `unitForm`.

### 8. Five unpinned semantic edge cases across `19-narrowing.md`, `design.md`, and `phases.md`
- **Principles:** Local reasoning, No double standards, Readability
- **Docs & sections:** `docs/proposals/done/19-narrowing.md` Rules 2 & 4; `docs/work/done/narrowing/design.md`; `docs/work/done/narrowing/phases.md`
- **What is wrong:**
  1. **Reads in an `unreachable` region** (`design.md:23`): Dead statements after `return`/`panic`/`break` are still type-checked in Istalang (`statements.ts:75`). `design.md` does not specify what `x` reads as inside an `unreachable` region (returning `Never` would silently swallow real errors in dead code; keeping `reachable: false` alongside the last-known/declared facts so only `join` ignores the route avoids this).
  2. **`while true:` loop exit** (`design.md:43`): `decidedValue` treats bare `true` as undecided (`decided-conditions.ts:12-13`). State whether `while true: if x is not None: break` narrows `x` after the loop (no guard-false route) or joins an un-narrowed guard-false route.
  3. **Sendable/inert closure wording & missing test** (`19-narrowing.md:76-77`, `decisions.md:97`, `phases.md`): *"A sendable closure is checked against the declared type of what it captures"* is ambiguous between (a) computing closure `Send` (`capturedSend` in `nested-types.ts:131`, which already reads declared types via `capturesOf`) vs (b) disabling narrowing inside the closure's body (note: lambdas don't write `sendable` on their head in Istalang). Also add a sendable/inert capture test to N2a (`x: Int | SharedHandle` narrowed to `Int` captured by `spawn { use(x) }`).
  4. **`x == none` operand form** (`19-narrowing.md:54,153`, `design.md:29`): Clarify whether `const empty: None = none; if x != empty:` narrows (any expression of type `None` with `fits !== 'converted'`) or only written `none` (`NoneLiteral`).
  5. **Final-`elif` `else:` hint mismatches & field-loop settling** (`19-narrowing.md:102`, `design.md:52`): `19-narrowing.md` says *"an `is` or `==` that binds nothing"* (missing `!=` and `is not`, e.g., `elif x != none:`), while `design.md:52` says *"preserves evaluation effects and any bindings the body uses"* (allowing unused bindings + adding an effects requirement absent from the proposal). Also `decideComparison` currently emits 5421 inside `checkIs`/`checkEquality` before `checkIf` sees the enclosing `elif`, and `contexts/passes.ts:194-202` settles 5421 across field-loop passes by exact `message` equality — `design.md` must specify where 5421 is emitted so it doesn't double-report or break `Passes.settled`.

### 9. Process sizing and stale/contradictory doc references (lower priority)
- **Principles:** Clean Dev D (trust nothing stale, leave docs true); right-sized verification process
- **Locations & issues:**
  - **N0 process sizing (`plan.md:16`, `phases.md:17`):** N0 is a behavior-preserving refactor (Q123); a cold reviewer + `npm run verify` + parity replay against N0's parent commit suffice — a separate cold QA agent authoring spec e2e tests adds ceremony without value. Also `phases.md:17` points to `../type-algebra-shrink/verification.md`, whose SHA-256 digests and `$GIT_COMMON_DIR/.../ce74b76a` cache target an older commit before P6 and trailing lambdas; N0 must compare against its own parent on `main` (`fca298f0c`+), not `ce74b76a`.
  - **Stale/contradictory doc items in this uncommitted diff:**
    - `docs/work/tracker.md:41` links to `narrowing/design.md#open-questions` (deleted heading; now `#settled-questions`).
    - `docs/proposals/done/19-narrowing.md:194` still claims *"inlay hints show the narrowed type at the use"*, contradicting settled `review-findings.md:44`.
    - `docs/work/done/narrowing/phases.md:28` says *"Pin ... code actions"*, contradicting `decisions.md:105` and `phases.md:21` (*"with no code action"*).
    - `docs/work/done/narrowing/phases.md:31` still lists *"the integration of P6's optional propagation"* as end-of-branch work even though `design.md:56` notes it shipped at `69bea17fb`.
    - `docs/work/done/narrowing/research.md:44` still references Proposal 20's dropped named tuples (`t.q`), and `design.md:21` cites baseline `b0b5024d0` instead of current `main` (`fca298f0c`, which added block lambdas `{ it + x }` — N2a should test block lambdas capturing narrowed names).

---

## ROOT CAUSES AND DESIGN-LEVEL ISSUES

1. **Designing narrowing as a bolt-on pull layer instead of fitting `BodyChecker`'s existing single-pass + `here()` + `PassTable` model.**
   Half of `design.md`'s complexity (pull-based `factsAt`, ancestor walking, 4-key snapshot/incoming-fact cache, speculative rollback, boolean-diamond optimization gate) traces back to one stale assumption in `research.md` (`4d93595d`): that postponed lambdas prevent forward region tracking. Because `BodyChecker.here()` already captures and restores lexical context, propagating an immutable `Region` forward eliminates the ancestor walker, eliminates the cache, handles desugared core trees (`ChainedComparison`) natively, and makes diamonds linear by construction.

2. **Inventing parallel concepts instead of unifying with existing compiler abstractions.**
   Four parts of the design risk building second implementations of machinery the compiler already has:
   - Positive/negative pattern evidence (`WalkedPattern`'s `matched.part.type` + `remainingOf` already compute `if`/`match`-identical types).
   - Narrowed projections (`PartStep` `'member'` / `outOfUnion` already projects optionals, unions, `any` downcasts, literals, generic meets, and no-op differences while keeping parametricity sound).
   - Optional presence in lowering (`holdingOf(context, type, noneType)` already decides whether a concrete type can hold `none`, unifying `Int`, `T = Int`, `T = Int?`, `any`, and over-budget types).
   - `is not` binding refusal (the binder already owns testing-pattern bindings and P6's 4025/4022 constant check; putting `is not` binding refusal there avoids cross-phase diagnostic coordination).

3. **Narrative design before concrete contracts, producing false parallelism and omitted features.**
   `design.md` describes intent in prose without specifying exact contract types (`PathStep`, `Region`, `BodyFacts`, `FieldRead` variant arm, checker layer placement), without designing two settled N2a features (`let` widening and literal-exclusion dropping), and by deferring the `N2b ∥ N2c` interface to N2a. Writing those ~5 small contract types first immediately exposes that `N2b` and `N2c` collide on `match.ts`/`control.ts`/`Region`, while `let` widening + literal-exclusion dropping is the actual independent seam that can run in parallel.

4. **Missing downstream invariant sweep when relaxing checker guarantees.**
   P19 relaxes two long-standing checker invariants: optional operators now accept non-optionals and bare `T` (`mayBeNone` instead of `admitsNone`), and reads can now yield types narrower than their storage (including `Never` after generic substitution). Downstream consumers (`lowering/values/optionals.ts`, `lowering/flow/parts.ts`, `rules/flow/build/flow-builder.ts` globals, `rules/flow/build/control.ts` `ifFlow`, `rules/parametricity/flow-uses.ts`) encode the old invariants with `unreachable` or implicit-widening assumptions. Every checker invariant relaxation should explicitly audit Flow IR, Parametricity/Lifetimes, and Lowering in `design.md`.

---

## ARCHITECTURE DOC

`docs/arch/architecture.md` is accurate for current `main` (nothing implemented yet). Once P19 lands, it will need updates for:
- `compiler/checker/rules/` (the narrowing region module — placing it in `rules/narrowing/` fits the existing `rules` layer in `.dependency-cruiser.mjs` beneath `constructs/*` with no cruiser edit).
- `compiler/checker/contexts/body-context.ts` & `wiring/body/` (narrowing unit on `BodyContext` and captured in `BodyChecker.here()`).
- `compiler/checker/surface/checked-field.ts` (`FieldRead` variant arm) and `checked-body.ts` / `denotation.ts` (any new `BodyFacts` / `joinedFacts` entry for receiver variant facts).
- `compiler/checker/constructs/expressions/operators/decided-conditions.ts` (updating its "Nothing narrows" note) and `compiler/syntax/expressions/` (shared condition structure if extracted there, plus `Is.negated`).
