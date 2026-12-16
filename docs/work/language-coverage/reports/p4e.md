---
status: done
---
PHASE p4e — done

SHIPPED: every editor sweep passes on P4c's sampled corpus, each run alone under the heavy lock. On the final run all of `src/editor` passes, 93 files, 9159 tests (QA's run). Fixed at their causes:
- Checker (lookup):
  - field denotations at declaring names in recursive aliases, beside a mapped member, and in shape entries (keyed type where there's no upper bound);
  - `accessibleMembersOf` lists union-shared fields, fields through an open type's bound, and getters through a constant's exact digits;
  - a mapped type's field (a rest binding's too) keeps its source field's declaration;
  - a parameter-bounds crash on an error argument (`Unreachable: A bound names no variable.`), with a conformance file `invalid-nested-bound-arguments.ista`;
  - `checkAlias` records a recursive alias's body types.
- Language service:
  - hover shows a literal type that is a key, then the field it names;
  - pattern completion against a type parameter reads its bound (`lookup.openUpperBoundOf`);
  - rename refuses a declaration that a module's `*` imports make ambiguous where it uses the name (`ambiguous-renames.ts`).
- Sweep oracles:
  - references tests share one rule for a renaming alias's uses (`isAliasUse`);
  - formatting compares against the checked format of the program's own tree;
  - signature help follows `@AliasFor` labels and pattern parameters;
  - completion sets aside unasked bare variants (ET-11), imports of one module listed twice, and items the parser refused (`insideMisparsedItem`, shared with semantic tokens);
  - the rename sweep's computed part is the modules writing a computed type;
  - `isLookedUp` treats import aliases and `infer` binders as declaring.
- Tests are titled by tree path (`taskTitleValueFormatTruncate: 0`, `OpenDocument.name`).

DEVIATED: none. The checker fixes surfaced only through the editor sweeps, so they are in this phase. Two experts did the checker work in this worktree: ravune did denotations, the bounds crash and mapped fields; zepine did member listing.

PLAN IMPACT: navigation's refusal tests live in `rename-refusals.test.ts`. `insideMisparsedItem` (language-service.test-kit.ts) is the one predicate for "lies in an item the parser refused". Lookup has `openUpperBoundOf`.

DEFERRED: none.

DEBT FILED:
- the `unmetTrait` wording names the whole argument for a nested shortfall (`f3(Box{v: 1})`);
- (reviewer) hover defers to another node two ways, and joins `Found`s by hand;
- (reviewer) the editor sweeps' oracles re-derive the service's rules, so each corpus growth adds one more exclusion.
- Debts ticked: the editor corpus sweeps, `rename.sweep`'s `/computed/` part, `literal-field`, `references.test.ts`, QA's rest-binding rename, QA's seed-415060304 rename.

QA: nezafo (r58), first round, VERDICT: fail. Two rename sweep draws failed:
1. renaming a field misses `rest.views` reads through a rest binding (seed 452671934, `views` in rest-patterns.test);
2. renaming `fn limit` in pattern-constants/fn-other turns `invalid-constant-beside-function`'s 4022 into 4025 (seed 415060304).

Recheck, verbatim: "VERDICT: pass. The fix commits resolve both violations, so I recorded `herd verdict p4e approve`. ... Rest binding rename: the fix is in `95f80c2a3`. `rest.views` now denotes the same field as the struct's `views`, and the rename test I added now passes. ... `fn limit` ambiguity: rename now refuses a declaration that a module's star imports make ambiguous where it uses the name ... Editor sweeps: `src/editor` under the heavy-test lock passes, 93 files and 9159 tests. ... The rename sweep still draws random names with an unseeded sampler. One passing run doesn't prove the next draw passes."

REVIEW: vilato (r57), first round, VERDICT: changes required. Must fix:
1. `Lookup.upperBoundOf` hand-rolled `openUpperBoundOf`;
2. two ways to recognise an alias's uses (a corpus-wide `aliasSpellings`);
3. two parse-error predicates;
4. signature help's `boundText` copied `patternText`;
5. banners not rewrapped.

Correctness: `namesImportedAgain` compared path text, not loaded modules. It also asked whether `checkAlias` now reports new diagnostics; I answered with probes: the same diagnostics before and after.

Recheck 1: "APPROVE. All 5 findings and the namesImportedAgain correctness point are fixed at their cause". Recheck 2: "APPROVE. ... The ambiguous-* rename refusal is precise ... and is pinned. The rest-binding field declaration is pinned in denotations.test.ts." Its nits 1 and 2 are taken (TSDoc, and a test that an unused ambiguity refuses nothing). Nit 3 is not taken: mapped fields keep declarations two ways, `restType` pre-listing and `declaredRead`, each justified while there are only two.

RISK:
- The rename sweep samples names unseeded. Ten times the draws (200 per test) gave no counterexample before the 120 s limit, but a later draw may still find one.
- The completion sweep's exclusions mirror service rules (filed).
- The rename sweep's computed part grew to about 640 names in 3 slices, all passing.
- Two cohesion hits (`testedFit` misplaced, `src/foundation/structures` crowded) predate P4e on the task branch.
