---
status: done
---
PHASE P2a — done
SHIPPED:      `__caller` is built on a single hidden context parameter. A function that reads it gets a parser-added `__context`, the struct pattern `{__caller}` typed `{__caller: Caller?}` (`contextStructOf`, `checker/surface/declared/parameters.ts`). The checker keeps it last in a function's parameters; the entry takes it first.
              - `FunctionType.context` is a new `functionSlots` role. Its type key spells `using…` only when a context is present, so existing keys are unchanged and the caller-key golden is byte-identical.
              - A value of one context fits a function type of another through a new `context` Conversion, `contextFitOf`. It composes with `asyncFitOf`.
              - Binding gives the hidden parameter the source `{kind:'context'}`; no argument can fill it, by position or by name.
              - In lowering, one path, `withContext` in `calls/contexts.ts`, fills, places and releases the context for declared calls, value calls, starts and wraps.
              - `calledContext` puts the caller's key in a direct or constrained call and `none` everywhere else.
              - The entry's parameter order lives in `tables/entry-parameters.ts` only (`entryOrdered`, `entryTakenApart`).
              - The wrap rebuilds the context the wrapped value needs through `rebuiltAs` with a `FieldTaking`.
              - Removed: the `default` pun, `isCallerParameter`, `namedOnly` and the caller hand-on by name.
              - §6.1, `docs/reuse`, `architecture.md` and `tsm.json` are updated.
DEVIATED:     Neither below changes the plan's scope.
              - `valueSlotsOf` is unchanged. Value calls read `FunctionType.context` in lowering, because lowering passes a value call's arguments by position and never reads a binding. `withContext` is the single path; the reviewer accepted this.
              - Structural changes made along the way:
                - `emitCall`/`emitPrimitive` moved to `calls/call-instructions.ts` to break an import cycle.
                - `parameter-types.ts` merged and renamed to `entry-parameters.ts`.
                - The context helpers live in `checker/surface/declared/parameters.ts`, which keeps both folders within the cohesion tool's per-folder entry limits.
PLAN IMPACT:  For P2b:
              - **Named-shape clauses.** For `using Ctx` the parser cannot know the field names, so it cannot build the `{…}` pattern. The binder needs another way to bind those names in the body.
              - **New fields.** `contextStructOf` holds only `__caller` and is unreachable on any other field. Written clause fields extend it there.
              - **Frame providers.** `calledContext` takes no frame providers yet. P2b adds them as another source in its field callback.
              - **Type text.** Function-type text does not print the context; P2b adds it.
              - **Spread fill (P2c's).** `...s` filling `__context` must go through `withContext`.
DEFERRED:     none
DEBT FILED:   - [ ] Pre-existing (P1 baseline 1a5db587d): a function value wrapped to another type (`wrappingEntry`) doesn't hand a `mut` parameter's value over (filed by QA).
QA:           p2a QA: verdict changes. 1) Regression: context wrap does not compose with async wrap. `const f: ista async fn() -> Caller? = who` and `spawn(who)` (who reads __caller) now fail 5001 ("Expected ista async fn() -> Caller?, found sendable fn() -> Caller?"); both compiled and ran on P1 baseline 1a5db587. Repro: test/conformance/06-functions/01-function-declarations/caller-values-async.test.ista (new, fails until fixed): `npx vitest run test/conformance/06-functions-1.test.ts`. 2) docs/arch/architecture.md:573 still describes the removed mechanism (`__caller: Caller? = none`, `BoundSlot.namedOnly`, implicit-callers.ts, "only a name binds it", emit-call.ts default fill). Everything else in P2a verified; new passing net: caller-values.test.ista (28 cases). Debt filed in debts.md (pre-existing wrap does not hand over mut params).
              → fixed in 75b1bf49f; recheck: "viriba (r8) recorded approve on p2a."
REVIEW:       r6 first: changes required (index-permuting layout at six sites; three fill paths; `rebuiltAs` duplicate; context release missing at starts/wraps) → fixed in 9350caa31.
              "p2a re-review (75b1bf49f, 5302acf17): APPROVE. Context wrap composes with asyncFitOf, so no second async rule. The wrapping nit is fixed (the parameter list is split once, positions passed down). The stale __caller paragraph in architecture.md is corrected. The new conformance suites cover value, conversion and async paths. The filed debt is pre-existing and correctly scoped. Validate on your own."
RISK:         - Each call to a function that has a context allocates one struct. This now includes every direct call to a function reading `__caller`; the design accepted this cost.
              - `contextFitOf` judges field fit with ordinary `fits`. A field conversion inside the wrap goes through `fittedIn`, which has no test beyond `Caller?`.
