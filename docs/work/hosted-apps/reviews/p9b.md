---
description: phase review of hosted-apps P9b (merge fixes: interface schema directions, member diagnostics, typeof, lowering entry, any(C) instantiation check) — read before fixing or re-reviewing P9b
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [review, hosted-apps, p9b]
---

# P9b review

```
REVIEW: phase P9b
VERDICT: changes required
```

This is a second opinion. Check each finding yourself and decide; none of it is an instruction.

I read `ecc4a8d26` (the phase's commit) and the merge `ea896da78`, whose only conflict was in
`test/bpms-app.test.ts`, resolved cleanly. I also probed two things by hand:
- 5156 fires through a generic callee, a trait witness (`b.boxed()`, `viaTrait`), a lambda, and a
  function value (`const g = direct<T>`).
- `typeof(f)` and `const copy = f` give the same type for defaults, rest, `mut esc`, live async and
  extern functions.

The plan's items are done, with two gaps (Q1 below). The fixes are small.

## QUALITY: must fix

1. **Docs stay true (D) / scout rule.** Quality 14 ("compiler citations") is unfinished.
   `docs/arch/boundary.md:224-240` still describes the interface as it was:
   - "with its JSON Schema" (one schema);
   - a single `types` given as `$defs`;
   - it cites `describe.ts`, which this phase deleted.

   It should say that a schema is per direction (`types.read`/`types.write`, `JsonDirection`) and that
   `describeProgram` now lives in `lowering/lower.ts`.
   Cost if unfixed: the next session working on the boundary starts from a contract that no longer exists.
2. **Cohesion by feature.** `hereOf` moved into `body-checker/narrowing.ts` only so that `index.ts` gets under
   400 lines.
   - It composes functions, sugars and narrowing into a `Here`, and `Here` is defined in
     `scopes/body-locals.ts`.
   - That makes narrowing.ts's banner cover two topics ("…is here too").
   - The merge review named this exact root cause: "splits made for the line limit".
   - Direction: put `hereOf` beside `Here` (body-locals.ts, type-only imports), or in a module of its own.
3. **Readability.** In `src/cli/program-interface-schemas.test.ts` the new
   `describe('the two directions of a schema')` sits between `echoing`'s TSDoc and `echoing`, so
   `/** The interface of the program main… */` now documents the wrong node. Move the block above the doc.
4. **Make illegal states unrepresentable.** `instantiatedPairs` (`surface/body/instantiated-conversions.ts`)
   returns an array whose last pair always exists.
   - `instantiated-fits.ts` then needs `steps.at(-1) ?? unreachable(…)` and `steps.slice(0, -1)` to undo that.
   - Direction: return `{ intoMember: Pair | undefined; into: Pair }`. Both callers get simpler and the
     `unreachable` goes away.
5. **Naming (E: rename when semantics change).** The noted check `reduces` now runs two checks: type matches
   reduce, and any-entries still fit.
   - Its handler also re-tests `declaration.kind === 'FunctionDeclaration'`, which `AnyEntries.misfit`
     already guaranteed. It does this only to narrow the type for `declaredFunctionName`.
   - Direction: rename the check after what it is (the instantiation's checks), and let `AnyMisfit` carry
     what the message needs, so the redundant guard goes.

## QUALITY: filed as debt

None. Everything above is this phase's, and it is cheap to pay now.

## CORRECTNESS

No defects found. Two questions:

1. **Integration 2 (question).** `held` is now read once, from `described.externs`, but that list comes from the
   **unoptimized** Definition (`hostExternKeys(lowered.definition)` in `describeProgram`), while each start's
   `reaches` is computed from the **optimized** module (`assemble.ts`).
   - If the optimizer drops an extern's only call, the interface lists an extern that the module described
     doesn't hold and that no start reaches.
   - Is that intended? Otherwise, compute `held` from the optimized Definition that `interfaceOf` receives.
     That one input is what the merge review asked for.
2. **Plan deviation (process).** The plan said 5026/5021's admit lists exclude "instantiated generics per
   design §2". The phase rewrote design §2 instead, because spec §5.1 admits "any type arguments it is
   given". The spec supports that, but the reversal is recorded only in debts.md. Add a decisions.md line
   so the plan and the record agree.

## ARCHITECTURE DOC

`docs/arch/boundary.md` needs the update in Q1. `architecture.md` is still accurate.

## Smaller, optional

- `json-schemas.test.ts` finds the text-crossing types with a regex over the std sources. That only holds
  while every such witness is written exactly `fn toJson(self: X) -> json.Json: json.encodeText(self)` on one
  line. It is acceptable while the std stays formatted. Reading the witnesses from the checker would hold
  for any spelling.
- `computedValues` / `typeofValues` are prose beside their rules, not read from them. That is fine as
  colocation, but nothing ties the two together.
- The worktree has an untracked `src/compiler/checker/types/written/names/probe.test.ts` with
  `console.log`s. Don't commit it.

## ROOT CAUSES

- **Citation checks cover only `docs/reuse`.** `npm run citations` runs `tsm mentions --stale docs/reuse`, so a
  deleted module cited in `docs/arch` survives every verify. That is why Q1 slipped through after the merge
  review listed citations explicitly. Extending the check to `docs/arch` turns this class of finding into a
  lint failure instead of a review item.
- **Line limit treated as the goal, not the signal.** `hereOf` is the same reflex the merge review flagged:
  cut where the count needs a cut, not where the concern ends.

## Re-review of 3e881798d

```
VERDICT: approve
```

This is still a second opinion; check it yourself.

Each must-fix item is paid:
- `boundary.md` describes the two directions and `describeProgram` in `lower.ts`.
- `hereOf` sits beside `Here`, and its `tsm.json` exception is gone.
- The doc comment is back on `echoing`.
- `instantiatedPairs` returns `{intoMember, into}`, so the `unreachable` is gone.
- The check is renamed `instantiates`, and `AnyMisfit` carries the function's name.

Correctness question 1 is resolved: `held` is read from the optimized Definition, and both the extern list and
`reaches` read that one input.

The any-entries rewrite now reuses the existing `calleeClosure`, the same rule that reach and expansion
use for cycles, and drops its own memo table. That is less code, and it closes mutual recursion soundly,
with a test for it.

Still open, and not blocking:
- The design §2 reversal has no decisions.md line.
- An untracked `noted-checks/probe.test.ts` is in the worktree. Don't commit it.
