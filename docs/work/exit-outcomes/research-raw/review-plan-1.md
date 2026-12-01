CHANGES

REVIEW: plan (exit-outcomes, F7: design.md + plan.md @ e427b5303)
VERDICT: changes required. One blocker: the std encoding at the centre of the design doesn't resolve as written, and the plan's 1 ∥ 2 split assumes it does.

This is a second opinion from a cold read. Check every finding yourself and make your own call.

Probes: fresh dist, `node dist/cli/main.js run/check` on scratch `test/zz-try*.ista` (deleted afterwards).

## QUALITY / DESIGN — must fix

1. **BLOCKER: the rows' `op_call` overloads are ambiguous (5003). Location: design.md "What reaches the handler" ("one `op_call` overload per row is chosen by ordinary resolution on that concrete `W`"), and plan Phase 2.**
   Prototype: `Tried<W, M>`, `catch<E, U>(Fn<(E,), U>) -> Caught<E, U>`, and two rows:
   `op_call(self: Tried<Result<T,E>,M>, handler: Fn<(), Caught<E,U>>)` and `op_call(self: Tried<T?,M>, handler: Fn<(), Caught<None,U>>)`.
   `try { parse("1") } catch fn(e): e.length()` gives **5003 "Several 'op_call' take (Tried<Result<Int, String>, "simple">, _)"** plus 5100/5214.
   - Cause: `Result<…>` also fits `T?`, so both rows apply. Their handler parameters (`Caught<E,U>` and `Caught<None,U>`) can't be compared, so `mostSpecific` can't choose between the rows.
   - Control 1: give every row the same handler type (`Fn<(), Int>`). All five rows then choose correctly, sync and async alike (`["R","O","F","FR","FO"]`).
   - Control 2: keep only the Result row. `e` is then typed `String` and the program runs (`[1,5]`). So the `{ catch(fn(e): h) }` short form works; the row choice is what fails.
   - report-inference §1 already logged a failed callable-struct prototype ("two `op_call`s … `find` 5100"), yet the design treats per-row resolution as settled.

   Principle: Step back / Clarify before implementing (B.1). The design's core mechanism is unproven, and the plan's parallelism rests on it.

   Cost if unfixed: Phase 2 hits this on day one. The fix then lands either in the checker's ranking (`resolution/choosing`), which is Phase 1's territory and also Q140/B227's, or in an improvised std encoding. Both happen mid-flight, after the 1 ∥ 2 split has been made.

   Direction: before forking, make a ~30-line throwaway prototype of all five rows with real handler types the gate for this plan. Then choose between:
   (a) a §6.3 ranking rule, for example "specificity compares parameters whose argument is not a postponed lambda". That is a spec plus checker change, and it becomes part of Phase 1, so Phase 2 can no longer run in parallel.
   (b) an std encoding that works with today's ranking, found by the prototype.
   Write the result into design.md.

2. **SHOULD-FIX: an inferred body that mixes `None` and `Result` exits is caught silently and wrongly. Location: design.md "Inference" item 1, plan Phase 1 acceptance.**
   - With G2, a body containing both `find(s)?` and `parse(s)?` infers `Result<…>?` (report-inference §2 "Interactions").
   - Under `try`, `Tried<Result<T,E>?>` matches only the `T?` row (probed: `T?` takes any `W`). The handler then sees `None`, and the `Err` passes through as the value.
   - §12 already says "A union with explicit `Result` and `None` alternatives requires `match`".
   - Principle: make illegal states unrepresentable / Step back. Reject a mixed-exit inferred body at the second kind of `?`, as one rule. Don't add a row for it.
   - Phase 1's acceptance should list this case. The planned property test doesn't cover it.

3. **SHOULD-FIX: `try` over work that can't fail is accepted silently. Location: design.md table.**
   - `try { 5 } catch { 0 }` chooses the optional row (probed: `"O"`). `e` is typed `None`, and the handler can never run.
   - The table has no row for it, and no acceptance criterion covers it.
   - Decide: either a compile error (state where it comes from) or explicitly allowed. Record the decision in the table and in Phase 2's acceptance.

4. **SHOULD-FIX: a `try` with no `catch` does nothing, and no diagnostic says so. Location: design.md "Surface".**
   - `try { charge() }` as a statement compiles cleanly (probed). `Tried` only holds a closure, which is opaque, so the must-use rule (§16:33-43, 5025) doesn't fire.
   - Readers coming from other languages expect the block to have run.
   - Principle: reuse an existing construct before adding a rule. For example, make `Tried` disposable so 5025 covers it for free, or say why a bare `try` is fine.
   - Add an acceptance line either way.

## CORRECTNESS / PLAN

5. **SHOULD-FIX: Phase 3's inventory is incomplete, and "45 uses" can't be checked. Location: plan Phase 3, report-disposing §1.**
   The §1 table doesn't list:
   - `src/runtime/host/instance-ends.test.ts:57,345` (`case worker.disposing()` in host tests)
   - `src/compiler/proposal-13-transients-refusals.test.ts:69,76` (uses `disposing()` as its transient-future example and needs another future)
   - `src/editor/language-service/navigation/rename.test.ts:354`
   - the banner at `checker/constructs/expressions/calls/calls.ts:25`
   - spec §15.2:16's list of who resolves futures (already in scope) and `docs/arch/architecture.md`'s own-call paragraph

   The grep-style acceptance ("no `disposing` member … remains") catches these, so only the inventory and the count need fixing.

6. **SHOULD-FIX: Phase 3 mixes structural and behavioural change with no order. Location: plan Phase 3.**
   - Rewriting the uses changes observable order (the accepted change). Deleting the machinery is structural.
   - Principle: B.5. Do the rewrites first, as their own commit with outcomes re-baselined. Then delete the machinery, which must leave every outcome unchanged.
   - Acceptance can then attribute any diff to one of the two commits.

7. **SHOULD-FIX: the Phase 1 property test isn't falsifiable as worded. Location: plan Phase 1 ("a body's inferred result equals its result under a `Result<T, E>` call guide").**
   - It is false for bodies the guide rejects, such as the mixed exits in #2, or a body giving no `Result` at all.
   - Restrict it to bodies accepted under the guide, and name the generator (which producers, which exits).
   - Otherwise it shrinks into a handful of hand-picked rows.

8. **SHOULD-FIX: "exact `e` type" can't be checked by an `.ista` runtime suite. Location: plan Phase 2 acceptance.**
   - The exact type of `e` is a check-time fact. It needs a check-level test (corpus/invalid file or TS test with `const y: Never = e`-style probes), not a runtime assertion.
   - Say which.

## PROCESS

9. **SHOULD-FIX: the parallel split's contract is understated. Location: plan "Process".**
   - "Meet only at a block ending in bare `Ok(…)` infers" leaves out #1: ranking may become shared checker ground.
   - It also leaves out a shared file. Phase 1 and Phase 2 both edit spec §12 (`12-errors-and-panics/00-…md`), Phase 1 for the `pass` example and exits, Phase 2 to replace the "no try/catch" opening. No owner is named for that file.
   - Name the owner of §12, or split its sections between the two phases explicitly.

10. **SHOULD-FIX: the post-merge bare-`Ok` cases have no owner. Location: plan Phase 2 ("the bare-`Ok` cases are added after phase 1 lands (e2e … after both merge)").**
    It doesn't say who adds them or when. Assign them to the tech-lead as an integration step before the merge review, with its own acceptance line, for example `try { Ok(parse(s)? + 1) } catch fn(e): …` across all five rows.

11. **NIT: settle the open decisions before Phase 1 forks.**
    - Decision 1 (`xs.map(Ok)`) changes A2's scope (`named-functions.ts:186`).
    - Either record "fork proceeds on defaults" or settle the decision first.
    - An implementer must not have to guess mid-phase (B.2).

12. **NIT: design.md writes `Tried<W>`, but the struct needs the work's mark.**
    It must store `Fn<(), W, M>`, so it is `Tried<W, M>` (prototype). The value `catch` returns (a "value holding the handler") has no name. Name both in design.md so Phase 2's doc and the spec use the same words.

13. **NIT: "The handler … can't change anything but its own result" (design.md) is vague.**
    The handler is a closure, and the migration (report-disposing, `graceful.ista`) relies on it updating variables declared before the `try`. Say what is meant: its value is discarded on cancellation, and it can't await.

## ARCHITECTURE DOC
- Still accurate for now.
- Phase 3 must rewrite the own-call paragraph of `docs/arch/architecture.md`, which describes `worker.disposing()`. Plan says "arch docs" generally; name it.

## ROOT CAUSES
- **The pieces were proven, the whole wasn't.**
  - Each piece has evidence: the inference gaps, `onExit` + flag, the short-form `catch`. The composition, five overloaded rows with handler types that differ per row, was never run, even though report-inference recorded a failed callable-struct prototype.
  - The plan's parallelism ("meet only at bare `Ok`") inherits that unproven assumption.
  - Practice to adopt: before a plan forks, a design that leans on overload resolution gets one end-to-end prototype of the real signatures.
- **Choosing by specificity is the fragile spot, and the design leans on it again.**
  - B227, Q140 and report-inference §1 all come from "the placeholder accepts too much, specificity decides first".
  - The `T?` row accepting every `W` (#2, #3, and the ambiguity in #1) is the same root showing up in std. A `T?` pattern isn't a test for "this is an optional".
  - Fixing the choosing rule once, for lambdas, may remove #1 and #3 together. Weigh that before writing the std around it.
