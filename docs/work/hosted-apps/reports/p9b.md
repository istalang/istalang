---
status: done
---
PHASE p9b — done

SHIPPED:
- Interface schemas carry a direction (`JsonDirection`): start parameters and extern results as read, start results and extern parameters as written; `types` is `{ read, write }`, a named type in each direction it is mentioned. Annotation types are `KeyType`s; a start's `runs` is dropped (its `mark` decides it); format stays v1. Externs listed and each start's reach both read off the optimized Definition. Spec §17.3, design §5, proposal §7, docs/arch/boundary.md updated.
- The text-crossing std types are held to the std's `toJson … json.encodeText(self)` witnesses by a test.
- One member-mismatch renderer (`memberMismatch`) for 5130/5131; 5147 folded into 5131. Inference's `memberUnionOf` renamed `unionStoodForNow`.
- `typeof` reads its path through `namedPathOf` (now over `Identifier[]`); a function's value type through the one `namedFunctionType`, as `const copy = f` is typed.
- `compile.ts` goes through lowering's entry: `describeProgram` lives in `lower.ts` (describe.ts deleted), the leaves' key comes back with the leaves; one `namesDeclaration` for `--start` and `--const`; redundant key sorting gone; `bpms-app.test.ts` reads through `interfaceFormat`; `body-checker/index.ts` 395 lines; citations fixed; `keyOf`'s doc says a `--start` build gives none for other functions; one `wrappingOf`.
- Debts paid: start mark/async read off the type for both kinds, one `futureKindOf`; one `positionText`/`locationText` (`foundation/text/locations.ts`, the diagnostics renderer's too); 5026/5021 (and 5909) lists beside their rules; formatter's `qualified`, `typeof` through `enclosedDoc`.
- The verify failure (laws test, seed -1297560073) is a spec hole: a generic `T: C` at a union meeting C only through a function of its own put a member meeting no C into an `any(C)` (proved with `describe<T>(self: T?)`). Fixed per the human's decision (V): new 5156, `noted-checks/any-entries.ts`, refuses such an instantiation where it is written (closed over generic callees, witnesses, waits and call cycles via `calleeClosure`; reuses lowering's `instantiatedPairs`); the algebra keeps P8 and no longer reads `T: C` as inside `any(C)`. Spec §8.3 notes it. `CheckedBody.madeFits` added for it.

DEVIATED:
- Design §2 said 5026's admit list excludes instantiated generic functions; spec §5.1 admits a named function "with any type arguments it is given", so design §2 was corrected instead of the code (lead to add the decisions.md line).
- The `any(C)` fix went through two human decisions: A (reverted: its fallout reached lowering), then V (built). The noted check `reduces` is renamed `instantiates` (it runs both of an instantiation's checks).

PLAN IMPACT: `x is any(C)` on a value of a type parameter `T: C` is decided at run time, no longer "always true". A generic converting `T` into `any(C)` refuses a union argument meeting C only through its own function (5156).

DEFERRED: none

DEBT FILED: none (every P9b debt line ticked; `test/golden/extern-keys.txt` regenerated for P9a's strings move, which P9a hadn't committed)

QA: VERDICT: fail — "the 5156 check misses mutually recursive generics … A fix has to collect entries over the whole strongly connected group." Recheck: "p9b recheck 3e881798d: approve. Mutual-recursion any(C) escape fixed (my 2 tests pass; 3-cycle and swapped-parameter cycles probed OK). tsc, biome, depcruise clean; touched suites 83/83 pass."

REVIEW: VERDICT: changes required (docs/work/hosted-apps/reviews/p9b.md: boundary.md stale, hereOf placement, misplaced TSDoc, instantiatedPairs array, `reduces` naming; questions on `held` and design §2). Recheck: "P9b re-review of 3e881798d: approve."

RISK: 5156 is new user-facing behaviour (measured: no std, example or corpus program refused). The release-size and supplier-folding budgets are unchanged (option A's growth reverted). Full verify not run here (quick suite 13,399 green before the review fixes; affected suites after).

## Reopened: merge re-review (reviews/merge.md, "Re-review of the fix commits")

SHIPPED:
- Must fix 1: `AnyEntries` closes over reach's own `passingCallsOf` and `instantiatedThrough` (exported once, used by reach and the check), keyed by `typeKey`.
- Must fix 2: `typeof(f)` is `const copy = f`'s type by construction: `CheckerContext.namedValueType` checks the name as a value of its own (ConstantChecks, beside `constantNamed`); `wholeFunctionType` deleted.
- Must fix 3: `instantiatedPairs` returns `PartPair`s; `TypePair` deleted.
- Must fix 4: externs described from the optimized Definition only: `describeProgram` returns `describedAt(optimized)`, `held` read once (`heldHostExterns`) for the externs listed and every reach.
- Must fix 5: `partsConverted` wraps through `wrappedClosure`, handing it the entry `wrappingOf` found.
- Debts paid: `crossesAsText` from the reading witness (regex test deleted, a project's own text type crosses as a string too); one typed `shapeOf` for function and lambda starts; `unionForMember` through `unionText`; `heldHostExterns`/`reachedHostExterns` in `definition/analysis/reached.ts`, leaves typed `ConstantLeaf[]`; `Here`/`hereOf` one unit (`scopes/here.ts`), the facts table with its types (`facts/body-facts.ts`), `facts/index.ts` the entry.

PLAN IMPACT: none. For the lead: the re-review asks plan.md's P9b list to name the any(C) check (5156).
