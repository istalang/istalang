APPROVE

REVIEW: plan, round 5 (exit-outcomes, F7 @ 605c54894)
VERDICT: approve with debt. All round-4 findings are resolved:
- #1: the shared note contract is written (owner, optional `involves`/`subject`).
- #2: the cascade rule exists and every acceptance line now says "exactly one error".
- #3: Phase 2 is three ordered commits, and every former 5170 row is re-baselined.
- #4: answered (ship `@OnUnmet` now, per decision 6).
- #5 and #6: the design text and the invariant are in design.md.
- The arch doc is in scope.

Only nits remain, and none blocks forking.

This is a second opinion from a cold read. Check it yourself and make your own call.

## Nits
1. **The contract assumes phase 2 merges last. Location: plan "Shared checker contract".**
   - It says phase 1's new 5001/5107 sites "carry no hint until phase 2's rebase, which attaches them". If phase 1 merges second, nobody attaches them.
   - Say "whichever of 1 and 2 merges second attaches `involves` at phase 1's sites", or make it the tech-lead's integration step.
2. **The cascade rule changes existing output beyond `try`. Location: plan Phase 2, commit (3).**
   - Any existing corpus or TS test that asserts a 5100 after a 5002 changes too.
   - Add an acceptance line: such rows are re-baselined, the way the 5170 rows are.
   - It's a behaviour change to diagnostics, not a hint. It could be its own commit, but that's optional.
3. **The F41 tracker row is stale after phase 2.** It still says "plus a spurious 5100 at `catch`". Update it in phase 2's commit that adds the cascade rule.

## ARCHITECTURE DOC
Phase 2 now names `docs/arch/architecture.md`, and phase 4 names its updates. Accurate.
