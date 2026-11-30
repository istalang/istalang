---
description: raw plan re-review of P19 by p19-dizo, 2026-11-26 — read for the evidence behind the let-mutation, placement and N1 design fixes
status: archived
last_updated: 2026-11-26
---

REVIEW: plan (re-review of 70be5d125)
VERDICT: changes required

Note: Treat this review as a second witness and ideas, not authoritative instructions — validate each finding independently against the codebase and decide what to adopt.

The revision cleanly resolves the core structural issues from the first review: immutable forward `Facts` captured through `here()` replaces the pull cache/rollback, `N2a → N2b → N2c → N3` removes the `N2b ∥ N2c` collision, pattern evidence reuses the walked pattern + `remainingOf`, N1/N2a/N3 lowering invariants are surfaced, and N0 drops unnecessary QA.

However, the newly introduced `let` narrowing design, the `checker/rules/narrowing/` contract placement, and a few N1/N2a/N2c seams have concrete soundness, compiler-crash, and dependency-cruiser defects that should be fixed before N2a–N3 (and before N1 finishes `5?` / `5?.toString()`).

---

QUALITY — must fix

1. **Step back / Local reasoning / Fix cause, not symptom** — `let` narrowing has two major holes: (A) mutable places on narrowed `let`s corrupt types or crash lowering, and (B) the syntactic pre-scan for `let` mutations is unsound under Istalang's implicit `&self` / `op_call(&self)` and loop back-edges.
   - Where: `docs/proposals/done/19-narrowing.md:77-90`, `docs/work/done/narrowing/design.md:61,63,65-69`, `docs/work/done/narrowing/phases.md:20-21`.
   - **A. Narrowed `let` as a mutable place (unspecified; crashes lowering):**
     - `checkChangedPlace` (`resolution/calls/places.ts:67`) calls `context.placeType(node)` → `expression(node)`, and `readReceiver` (`method-receivers.ts:53`) calls `settled(x)`.
     - Failure scenarios:
       - `let x: Counter? = ...; if x != none: x.inc()` (with `fn inc(self: &Counter)`) or `take(&x)` (with `fn take(&c: Counter)`): passes typechecking at narrowed `Counter`, then `flow/build/places.ts:172-176` roots the `Place` at variable `x` (`Counter?` cell) and `lowering/flow/places.ts:154-164` passes a `&Counter?` reference to a `&Counter` parameter (validation failure / memory corruption).
       - `let b: Box? = ...; if b != none: b.v = 2`: passes checking at narrowed `Box`, then `lowering/flow/places.ts:201-265` calls `laidOutFieldOf(writer, Box?, 'v')` → `unreachable("'v' is no field of its struct.")`. (`Definition`'s `PlaceStep` in `src/definition/instructions/places.ts:28-32` has only `tuple`, `field`, `variant` — no union-member step.)
       - `let x: Int? = 5; if x != none: x += 1`: `assignments.ts:89-91` reads `assignedPlace` = declared `Int?` (so `x += 1` errors 5016 while `x = x + 1` works; and if LHS read narrowed, `flow/build/statements.ts:85` `place.read()` reads `Int?` without `PartStep 'member'`).
       - `drop x` (`rules/disposal/must-use.ts:68`) calls `context.expression(node.value)`: if `const x: Resource?` is narrowed to `None`, `checkDrop` rejects dropping it as non-disposable unless it reads the declared type.
     - Recommended fix: State explicitly in proposal + design that mutable places (`&x`, `&self` / `op_call(&self)` receivers, `x.f = v`, `x += v`) use storage/declared types (a narrowed `let` cannot be mutated through its narrowed view — suppress narrowing in `placeType` and refuse `&self` / `op_call(&self)` on a receiver narrowed away from its storage layout, or specify `x += 1` explicitly), and check `drop x` against declared type.
   - **B. Syntactic/binder pre-scan (`design.md:68`) is unsound in three ways:**
     - **Implicit `&self` and `op_call(&self)` have no syntactic `=` or `&`** (`docs/spec/06-functions/02-methods-and-static-functions.md:15,28`, `calls.ts:14-18`, `resolve/index.ts:255`): `box.reset()` (taking `&Box`), `x.clear()` (taking `&Int?`), and callable-struct `f()` (`op_call(&f)`) mutate with no `=` or `&` in syntax. A syntactic/binder pre-scan misses them in lambdas (`const f = fn(): x.clear()`), loops (`while cond: x + 1; x.clear()`), and post-closure calls (`const f = fn(): x + 1; x.clear(); f()`), producing runtime unsoundness (unwrapping `none`).
     - **"Where each `let`'s last assignment stands" (`design.md:68`) is unsound inside loops:**
       ```ista
       let x: Int? = none
       let fns: Array<fn() -> Int> = []
       for v in [5, none]:
           x = v                       # offset 80 (before the lambda)
           if x != none:
               fns.push(fn(): x + 1)   # offset 120 — no assignment textually after 120
       fns[0]()                        # x is now `none` -> unwraps `none` as `Int`!
       ```
       An outer `let` shares one cell across iterations (`spec §6.4:38`; only loop-body-declared `let`s get a fresh cell per iteration, `lowering/flow/variables.ts:12-14`). Source offset alone ignores loop back-edges.
     - **`while` condition runs every iteration (`design.md:61`):** In `let x: Int? = 5; while ok(x): x = none`, forgetting only before the body leaves `ok(x)` seeing `Int` on iteration 2. `while` must forget before `node.condition` (including mutations inside the condition); `for` checks `node.iterable` once before forgetting.
     - Cost if unfixed: Runtime type-safety violation (projecting `none` / wrong union arm without a tag check) and ad-hoc patches across `N2b`/`N2c`.
     - Recommended fix (simpler and sound):
       1. For **closures**, consider simplifying to Kotlin's rule: a closure never inherits narrowed facts on a mutated `let` (an unmutated `let` already warns `letNeverReassigned`, `variables.ts:183`; users write `const v = x`, which also makes the closure sendable). If keeping TypeScript 5.4's rule, disqualify any `let` mutated either after the closure OR anywhere in an enclosing loop around the closure (where the `let` is declared outside that loop).
       2. For **pre-scanning mutations** (loops + lambda-mutated `let`s), include assignments, destructuring targets, compound assignments, indexed writes, `&` arguments, AND method/call expressions on a `let` path where any visible/type-module overload of that name (or `op_call`) takes a `&` first parameter (or conservatively any call/method on a `let` path if you want zero signature lookup in the pre-scan).
       3. Specify `while` forgets before `node.condition`, `for` forgets after `node.iterable`.

2. **Stable dependencies / Separation of concerns** — Putting the narrowing contract in `checker/rules/narrowing/` and exposing `Facts` on `BodyContext` violates `.dependency-cruiser.mjs`.
   - Where: `docs/work/done/narrowing/design.md:29` ("Lives in `checker/rules/narrowing/` (the `rules` layer; no new dependency-cruiser entry). The body context holds the current `Facts`").
   - Concrete failure: `.dependency-cruiser.mjs:155,165,259,354-358` enforces `checker-body-contract-imports-above-inference`: `contexts/body-context.ts` cannot import anything above `types/inference` (including `rules/`, type-only imports included). In addition, `rules/` sits below `constructs/patterns/` (`.dependency-cruiser.mjs:165-166`), so `rules/narrowing/` cannot import `constructs/patterns/walk/` or `remaining.ts`.
   - Cost if unfixed: Immediate lint failure on the very first N2a PR, forcing an unplanned contract move mid-implementation.
   - Recommended fix: Follow the existing `contexts/scopes.ts` / `contexts/locals.ts` / `contexts/function-frames.ts` pattern: define the pure data shapes (`PathStep`, `ValuePath`, `Known`, `Facts`, `Outcomes`) and narrow `Narrowing` interface in `checker/contexts/narrowing.ts` (imports only `binder/entities.ts`, `syntax/`, `diagnostics/`, `typeModelLayers` — zero cruiser changes); implement `assume`/`forget`/`join` and the state class in `checker/rules/narrowing/`; extract pattern evidence in `constructs/patterns/` calling down into `rules/narrowing/`; wire it in `wiring/body/body-checker/index.ts`.

3. **Single source of truth / Contracts carry semantics** — Un-annotated `let y = x` (`design.md:69`) has no conversion back from narrowed `x` to declared `y`, producing an ill-typed Flow IR `copy`, and leaves widening/paths unspecified.
   - Where: `docs/proposals/done/19-narrowing.md:82-84`, `docs/work/done/narrowing/design.md:69`, `docs/work/done/narrowing/phases.md:20`.
   - Concrete failure: In `variables.ts:199-223`, when `node.type === undefined`, `context.expect(node.initializer, undefined)` records no fit. In `flow/build/statements.ts:33-34`, `bindTargets` emits `copy { into: y (Int?), from: value (Int), fit: undefined }`. Copying projected `Int` into `Int?` (or unboxed `Int` into `any(Stringable)`) without a fit fails Definition validation / corrupts the representation. Also unspecified: whether `let y = c` still applies `widened(beforeNarrowing, 'kept', typeRules)` (`variables.ts:221`, needed so `const c = 1; let y = c; y = 2` doesn't regress), and how `let y = (x)`, `let y = b.v`, and `let (a, b) = pair` behave.
   - Cost if unfixed: Runtime/validation crashes on `let y = x` for optionals, unions, and `any` trait objects; inconsistent hover/destructuring behavior.
   - Recommended fix: Specify the exact mechanism in `design.md:69` — cleanest is to compute `held = widened(beforeNarrowing, 'kept', typeRules)` (where `beforeNarrowing` is the initializer's un-narrowed type for a narrowed path), check `node.initializer` normally (keeping hover on `x` narrowed), and call `context.fit(initial, held, node.initializer)` so Flow IR re-wraps/re-boxes through the existing fit path (or explicitly choose reading `x` un-narrowed and note the hover behavior).

4. **One representation per meaning / Local reasoning** — N1 optional operators have two concrete bugs not covered in `design.md:79,85-86` (`5?` crash + `5?.toString()` unspecified result type and `optionals.ts:92` trap).
   - Where: `docs/proposals/done/19-narrowing.md:126-130`, `docs/work/done/narrowing/design.md:79,85-86`, `docs/work/done/narrowing/phases.md:18`.
   - Concrete failures:
     - **Plain `5?` in a non-optional function (`fn f() -> Int: 5?`):** `phases.md:18` says *"Plain postfix `?` warns and returns the value. Optional `?` propagates `none` only into a permitted return."* Today `propagate.ts:48-49` records `{ kind: 'none' }` and calls `context.returns.propagate` (which errors when `f` returns `Int`, and `flow/build/propagation.ts:20` emits `unitForm` typed as `Int`, failing `lowering/flow/operations.ts:119-121`). Conversely, recording no exit makes `flow/build/expressions.ts:219-220` emit `unknown`, crashing lowering (`operations.ts:73-76`). Needs a pass-through arm on `PropagationExit` (e.g. `{ kind: 'present' }`) for provably-present operands, while unconstrained `T` (`fn f<T>(x: T) -> T?: x?`) still records `{ kind: 'none' }` and checks the enclosing return.
     - **Redundant `5?.toString()`:** Neither proposal nor design states whether `5?.toString()` has type `String?` (matching Kotlin/Swift/TS, keeping `const s = x?.toString(); s ?? ""` valid, and matching `flow/build/chains.ts:84`) or `String`. And `optionals.ts:92` checks `unwrapped(value, ...) !== undefined` to flatten `T??` — if N1 relaxes `unwrapped()` itself to return `value` for non-optionals, line 92 becomes always true and silently breaks `T?` wrapping for every optional chain in the language.
   - Cost if unfixed: Crashes on `fn f() -> Int: 5?` and high risk of breaking all `?.` chains during N1 (already in progress).
   - Recommended fix: Add `PropagationExit` `{ kind: 'present' }` + `optionals.ts:92` flattening distinction to `design.md:79,85-86`, and state `5?.toString()`'s result type (`String?`) explicitly in `19-narrowing.md` and `design.md`.

5. **Minimal blast radius / No double standards / Contracts** — Five smaller contract & phase-ordering mismatches that will bite N2a/N2c/N3 implementers:
   - **`ifFlow` bug (`design.md:89`) triggers in N2a, not N2c:** `fn f(x: Int | String) -> String: if x is Int: "a" elif x is String: "b" else: "c"` uses only plain names (N2a). Once N2a narrows `x` to `String` for the `elif`, `checkIs` (`match.ts:105-109`) already calls `decideComparison(..., true)`, ruling out `else` and sending `flow/build/control.ts:69` into emitting `unitForm` into `given.result: String`. Move the `ifFlow` invariant audit from N2c to N2a.
   - **`x is not limit` binder vs link timing (`phases.md:19`):** P6's 4025 (`checkPatternConstants`) runs during **linking** (`binder/link/star-imports.ts:106-121`) so star-imported constants are visible. Reporting `is not` bindings during local binding (`binder/constructs/patterns.ts`) would fire *before* linking and emit both errors on `x is not limit`. Record negated pattern bindings during local binding and report them in `link/` right after `checkPatternConstants` (skipping `links.refused`), or check in the checker skipping binder-refused names.
   - **Narrowed field/tuple projection (`design.md:73,88`) & `FlowChecker` for module constants:**
     - `design.md:88` misdescribes `lowering/flow/parts.ts:119`: line 119 guards `isPrimitive(value.type, 'Never')` (the *source* type), not "only for primitives"; the missing guard is `isPrimitive(member, 'Never')` at line 157. And `stepRead`'s `readAs` widening-only behavior is avoided cleanly in N2c if `flow/build/member-values.ts:39-40` and `expressions.ts:readPart` emit the un-narrowed field/item `read` followed by `PartStep 'member'` (matching `design.md:73`).
     - In N2a, `FlowChecker` (`surface/checked-body.ts:333-344`) does not expose `constantNamed` (`names.ts:176`), so `FlowBuilder` needs `constantNamed` on `FlowChecker` (or declared-type lookup on `BodyFacts`) to construct a module constant's `global` at its declared type.
   - **Chained-comparison alias invalidation (`design.md:58`):** `forget(facts, path)` must also drop any synthetic `heldConstant` alias pointing at `path` (or a prefix/descendant), otherwise `if n != makeNone(&n) == none:` narrows `n` from a stale `$0` captured before `makeNone(&n)`. Keying aliases as `Entity -> ValuePath` (not `Entity -> Entity`) also handles N2c paths (`none != b.v < 3`) with zero change.
   - **Contradiction between `design.md:23` and N3 completion (`design.md:73`):** `design.md:23` says *"Facts are never attached to nodes or kept past the check"*, yet N3 completion (`editor/language-service/completion/places/member.ts:204-213`) runs post-check on `CheckedBody` where the receiver retains its enum type (`19-narrowing.md:104`). N3 needs a `BodyFacts` entry (e.g. `provenVariantOf(expr)`) with `joinedWith` and `instantiation` support — update `design.md:23` and name this surface entry.

---

QUALITY — minor / housekeeping (non-blocking)

1. `docs/work/done/narrowing/phases.md:4` still has `status: draft` (while `plan.md:4` is `active # approved 2026-11-26`), and `phases.md:26` still carries pull-model phrasing (*"Body checking owns the lexical region and checked read for a given use and pass"*).

---

ROOT CAUSES

1. **Importing TypeScript's `let`-narrowing mental model without reconciling Istalang's implicit-`&self` and `Place` semantics.** Switching Decision 1 to allow `let` narrowing cleanly eliminated the awkward bounded-widening / literal-exclusion-dropping design from round 1, which is a genuine simplification. However, unlike TypeScript (where mutation is always syntactic `=` or property assignment, and object references don't have tagged-union in-place `&` pointers), Istalang has (a) implicit `&self` / `op_call(&self)` mutations invisible to syntax/binder, (b) cell-backed `let` captures shared across loop iterations, and (c) strongly typed `Place`s (`&x`, `b.v = 2`) backed by storage layouts with no union-member step. That single mismatch produced both parts of Finding 1.
2. **Stating design invariants in prose without tracing the exact checker→flow→lowering seams.** Findings 2, 3, 4, and 5 all share the same cause: reasonable high-level intentions (`checker/rules/narrowing/` on `BodyContext`, `let y = x` starting narrowed, plain `5?` warning and returning value, `ifFlow` audited in N2c, nothing stored past checking) each collided with a concrete existing seam (`.dependency-cruiser.mjs` `bodyContract`, `variables.ts` + `bindTargets`, `PropagationExit` + `optionals.ts:92`, `checkIs` already deciding `elif`s in N2a, and post-check completion reading `CheckedBody`).

---

ARCHITECTURE DOC

Needs updates as phases land:
- `docs/arch/architecture.md` `checker/contexts/`: add `narrowing.ts` (if contract types live there per Finding 2).
- `docs/arch/architecture.md` `checker/rules/`: add `narrowing/` (forward narrowing facts and operations).
- `docs/arch/architecture.md` `checker/surface/`: note N3's variant `FieldRead` arm (`checked-field.ts`) and `provenVariantOf` on `BodyFacts` (`checked-body.ts`), plus N1's `{ kind: 'present' }` arm on `PropagationExit` (`propagation.ts`) if added.
