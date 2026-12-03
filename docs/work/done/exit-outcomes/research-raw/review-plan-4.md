CHANGES

REVIEW: plan, round 4 (exit-outcomes, F7 @ b9f2b4a0f; new phase 2 = diagnostic hints + @MustUse + no-case type match → Never)
VERDICT: changes required, all doc-level. The new phase 2 runs alongside phase 1 in the checker, but the contract between them is unspecified. Decision 7 also brings back a second error on F7's own rejected work. The vocabulary, folding `@Warn` in, and `@MustUse` taking over `Result`'s special case are sound.

This is a second opinion from a cold read. Check every finding yourself and make your own call. I take decisions 1–7 as given; the findings are about carrying them out.

## QUALITY — must fix

1. **SHOULD-FIX (concurrent contract): phases 1 and 2 now both change how checker diagnostics are reported, and the shared surface isn't specified. Location: plan "Process", Phase 2 scope ("5001 and 5002 attach their involved types").**
   - Phase 2 changes the 5001 and 5002 report sites and the checker's `'diagnostic'` note: `DiagnosticSubject`, involved types, and the render entry around `diagnosticsIn`.
   - 5001 has many sites: `fit`, `open-agreement`, `assignments`, `literal-fields`, operators, patterns and more.
   - Phase 1 adds or moves reports in exactly that area. G2 keeps 5404/5405/5437 at the `?` through a new producer. A1 adds agreement-driven 5001 mismatches in `returns.ts`/`open-agreement.ts`. A2 changes 5107 in `named-types.ts`.
   - Running both in parallel is fine. What's missing is a written contract. Both phases will otherwise invent one and disagree at merge (the plan-review rule: an unspecified shared contract is the loudest finding).
   - Specify:
     - the note field's name and type, and whether "involved types" is optional, so phase 1's new 5001 sites compile without it and simply carry no hint;
     - the owner of `checker/diagnostics/index.ts` and the note type;
     - whether phase 1 must attach involved types at the 5001 sites it adds (recommended: optional; phase 2 owns attaching them at existing sites).

2. **SHOULD-FIX: decision 7 brings back a cascade error on F7's rejected work, and the acceptance hides it. Location: plan Phase 3 acceptance ("a `Result?` work and an infallible work each give 5002 at the call with `RowOf`'s `@OnEmpty` text").**
   - The no-case → `Never` route is the same route report-rows measured with `case _`: a tag no `op_call` takes. It gave **"5002 … plus 5100 'E' at `catch`"**, because with no chosen `op_call` nothing types `catch`'s handler.
   - Round 3's 5170 had been the only error. Now the user gets the hinted 5002 plus an unhinted "Can't infer 'E' for 'catch'".
   - Generic work (F41) has the same pair, already pinned. Repeating that for these cases would make noise part of the contract.
   - Principle: B.2 (the user's seat) / Contain complexity.
   - Direction, one rule in one place: a call no overload takes doesn't report the inference failures of its postponed lambda arguments, since they are cascades of the 5002. Phase 2 owns the 5002 site and could own the rule. That also fixes F41's spurious 5100.
   - At minimum, make the acceptance state the full error count and codes for each rejected kind.

3. **SHOULD-FIX: Phase 2 mixes a language-semantics change with a new tooling feature, and the semantic change's blast radius isn't in the acceptance. Location: plan Phase 2.**
   - §4.6 "no case → `Never`" changes which programs compile. Everywhere else, the hint seam and `@MustUse` leave behaviour as it is. Those are different reasons to change (SRP / B.5).
   - Make the semantic change its own commit, after the `@Warn` fold.
   - Its acceptance covers only `Strings<…>`. Today 5170 is asserted by `test/computed/type-match-uses.test.ts` and six corpus files: `computed/invalid-computed`, `invalid-witness-match`, `invalid-instantiated-match`, `invalid-bare-struct-match`, `invalid-type-match`, `variants/invalid-calls`.
   - Under the new semantics, each of those errors either moves to where a value meets the `Never`, or disappears. A parameter typed by an alias with no matching case makes its function silently uncallable, with no error until someone calls it.
   - Acceptance should require, per former 5170 row, its new outcome: a moved code and span, or listed as now accepted. Otherwise the behaviour change is re-baselined blind. The std has no type-`match` aliases today, so the std is unaffected (checked).

## QUALITY — question / filed as debt

4. **QUESTION: `@OnUnmet` (trait placement, the 5101 subject, the `note` field) has no caller. Location: design.md "Hints", plan Phase 2.**
   - "Available, no std use yet." It adds trait placement, a subject at `witnesses/meetings.ts`, tests on a made-up trait, and spec text.
   - Clean-dev Step back: no abstraction without a caller you can name.
   - Decision 6 lists it, so this may be intended ("generic from day one"). If decision 6 only fixes the vocabulary, defer `@OnUnmet` to the first trait that wants it and file it as an F row. If it means "ship it now", ignore this item.

## CORRECTNESS / WORDING (nits)

5. **NIT: design.md's "Work with no row" doesn't mention the `catch`-side error.** Update it with #2's outcome.

6. **NIT: the render needs the alias spelling to survive. Location: design.md "Hints".**
   - The render finds the alias through the spelling the reduced type carries (`DeclaredAliasUse`).
   - State as an invariant where the spelling must survive: substitution into `Tried`'s arguments, the 5002 argument list, an instantiation reducing a generic body's use.
   - Add a test for the F7 path specifically: `try { 5 } catch …` renders the `@OnEmpty` text. As written, the acceptance checks only a direct 5001.

## PROCESS
- 1 ∥ (2 → 3 → 4) is sound once #1's contract is written. Phase 3 needs phase 2's annotations, and phase 4 needs phase 3's `try`.
- Phase 2 is now a medium generic checker feature. Its own reviewer and QA are warranted, as planned.

## ARCHITECTURE DOC
- Needs updates in phase 2, not listed in its scope:
  - the checker's diagnostics flow: the subject seam and render at the single exit;
  - annotation placement (traits, aliases, enums);
  - `docs/reuse/structures-and-invariants.md` or `diagnostics.md` for the hint table.
- Phase 2 names `docs/reuse/diagnostics.md` only. Add `docs/arch/architecture.md`'s checker diagnostics section.

## ROOT CAUSES
- **One sentinel, two meanings.** Decision 7 makes `Never` mean both "the empty type" and "no case matched (an error)". The hint machinery then tells the two apart through the alias spelling the type carries. AGENTS.md calls that punning and forbids it. Here it is a human choice (TypeScript's model), so the cost is the invariant in #6: every path that rebuilds types must keep the spelling, or the hint quietly disappears. Write that cost down where the next maintainer of type reduction will see it.
- **Errors cascade because the failure is found late.** Since no error stops at the `try`, the failure surfaces only at overload choice, and everything downstream of the choice (`catch`'s inference) fails too. #2's cascade rule keeps that consequence in one place.
