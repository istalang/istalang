---
description: plan of static-overloads — fix overloaded statics collapsing to one function; process and the single phase
status: active
last_updated: 2026-12-17
---
# static-overloads

Process: one phase, forked from the lead, with review and QA; the merge review is skipped because
the phase review sees the whole merged diff. Small fix at one root cause (lowering's entry keys),
plus the shared query that removes the gap behind it. Research: `research/root-cause.md`.

Final state:
- One checker query gives the overload set a function declaration is among in its own module:
  top-level functions by name, statics by owner and name, never the prelude's or another
  module's. Entry keys and the static clash check both read it; no other grouping of "statics of
  one name" remains beside `StaticFunctions`.
- `declarationKey` tells an overload apart by its position in that set, for top-level functions
  and statics alike. A declaration missing from its own set is an invariant failure, never a
  silent unsuffixed key.
- Lowering's tables refuse one key reached from two different declarations.
- A module function sharing a prelude function's name keys as it would without the prelude.
- Docs: entry-keys.ts banner, `docs/arch/definition.md` ("Names"), the query's TSDoc, the reuse
  index.

## P1 · Static overload keys

Scope: the final state above, with tests.

Acceptance criteria:
1. A conformance run test under §6.3: two statics of one name differing by arity and two
   differing by parameter type each run the overload the call chose, in both declaration orders;
   a static overload used as a value runs its own body; `Op.scale("s")` in
   `test/conformance/06-functions/04-function-types-and-closures/functions.ista` runs the String
   overload.
2. The starts of two static overloads point at two functions.
3. A unit test: tables given two declarations spelling one key fail; a declaration absent from
   its overload set fails.
4. A module function named like a prelude function with no overload of its own keys with no
   position suffix.
5. `npm run verify` passes.
