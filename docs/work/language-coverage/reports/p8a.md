---
status: done
---
PHASE p8a — done

SHIPPED:
- **Structural** (8b2a3c41c): the three over-cap files are split before any change.
  - `types/identity/type-keys.ts` is now `type-keys/`:
    - `index.ts`: the `TypeKeys` seam;
    - `structure.ts`: the structural walk and identity numbers;
    - `keys.ts`: own and canonical keys;
    - `spelled.ts`: spelled keys.
  - `parser.ts`, now 385 lines, composes `segment-places.ts` (where the parse stands among segments) and `function-bodies.ts`.
  - `copies.test.ts` is split by topic. The stand-in stress lines joined `stress-lines.test.ts`, which now reads its codes from `copies.test-kit.ts`; keeps, sends and clones went to `keeps-and-clones.test.ts`.
- **One policy for an error-built question** (da89ebd0f, e5be74115), split into the judge's binding and a reporting rule:
  - **The judge** (`meets/index.ts` `Unbound`): a variable nothing binds waits while the relations wait on the subject. Once they hold, it stands for the error type, which only an error in the subject or the alternative can leave unbound. Relations that hold and leave a variable unbound with no error is `unreachable`. Instrumentation over the conformance tree, the checker's and the std's tests found no such case.
  - **The reporter** (`parameter-bounds.ts`): an argument built of the error type fails its bound unreported, whatever else it misses. It now cites the judge's policy instead of contradicting it.
  - The error check is lazy: it runs only when a variable is left unbound.
- **`spelledKey` cost, measured.** Keying every level of 191 nested structs costs 185K characters in 9 ms, which grows with the square of the depth, as the keys' own text does. The banner states this and why reusing each part's memoized key was rejected.
  - `spelled-parts.test.ts` checks that each distinct part is spelled once: a 150-deep chain takes 151 spellings, and a 30-level shared DAG takes 31.
  - `spelled-keys.test.ts` checks that a deep key grows linearly with depth, and that each nested level is keyed by what it holds.
- **Readers of the types a condition names** moved to `reading/named-types.ts` (`typesNamedBy`, plus the new per-alternative `typesNamedIn`). This keeps `guarantees.ts` under its export cap and drops its `tsm.json` exception.

DEVIATED: none from the plan's intent. Two readings to note:
- **"No file over 400 lines is changed":** read as "no over-cap file grows". The five files over 400 that QA listed (`type-matches.ts`, `json-forms.ts`, `naive.test-kit.ts`, `types/type/index.ts`, `program-checker.ts`) only had their import paths rewritten by the type-keys move, and their line counts are unchanged.
- **"One home ... carried as a variant":** the reviewer separated the judge's policy (one home, `Unbound`) from the reporting rule (the report site). QA still notes that `mentionsError` lives in two places. A variant on `Met` meaning "met by an error" was not added: no second reporter needs it today.

PLAN IMPACT: none.
- `typesNamedBy`'s path changed (`reading/named-types.ts`).
- `IdentitySpelling` and `boundKeyOf` now come from `type-keys/structure.ts`, which is listed in `checkerSurface`.
- `Parser.recordedBodies`, `Parser.bases`, `addBody`, `moveBody`, `wholeSpanOf`, `isHeaderItem` and `restoringSegment` are now `parser.bodies.*` and `parser.segments.*`.

DEFERRED: none

DEBT FILED: none. The three P8a lines are ticked.

QA: ruvogi (r71), first round, verbatim (abridged): "VERDICT: fail. 1. Plan P8a, one policy for an error-built argument; 'every test that passed before still passes' — commit `da89ebd0f` removed the `mentionsError(argument) → 'failed'` short-circuit … A second diagnostic, 5134, now appears, and it spells the error type as `?` … expected: only `4000 Nope` on each function, as at base. 2. `npm run cohesion` … fails at HEAD with 2 violations … the new export `typesNamedIn` takes `guarantees.ts` to 12 exports. 3. Acceptance 'No file over 400 lines is changed' (literal reading) … The edits are import and comment path updates … Treat this as an ambiguity." Recheck, verbatim: "I recorded `herd verdict p8a approve` after re-examining `e5be74115`. Both violations are fixed. … `npm run cohesion` now reports no violations. … typecheck, knip and depcruise are clean. The quick suite passed 11048 tests, with one failure. … `accepted-aliases.test.ts` timed out at 121 s under full-suite load, against its 120 s limit. It passes alone in 60 s, so I treated it as a load flake. Two things stay as notes, not violations: Policy home: the judge still binds an unbound variable to the error type, and `parameter-bounds.ts` still short-circuits with `mentionsError`. … 'carried as a variant' is not done. `unbound-variables.test.ts`: the fix commit deleted it, because its hand-built case now hits `unreachable`. No test pins that invariant."

REVIEW: zodimo (r70), first round, verbatim (abridged): "VERDICT: changes required. QUALITY — must fix 1. … da89ebd0f dropped parameter-bounds' `mentionsError → 'failed'` short-circuit, so an argument built of the error type is now reported when another part misses its bound … base reports 4000 only. HEAD reports 4000 + 5134 … Fix: decide which policy you want. (a) Restore silence … That is a reporting rule, so it may live at the one report site, separate from the judge's binding policy. … add a conformance case pinning the choice. 2. Efficiency — `alternativeJudged` runs `errorStandsIn(subject, alternative)` eagerly … Make it lazy … QUALITY — questions 1. … If relations holding with a variable unbound and no error in sight can't happen … `unreachable(...)` there is smaller and louder than a policy branch plus a hand-built-state test. Checked and fine: the structural commit 8b2a3c41c …, the reuse/arch path updates, the spelledKey analysis." Recheck, verbatim: "P8a recheck: approve. e5be741 fixes all three findings. (1) The error-built argument stays silent at the report site, and mixedPart/mixedGeneric conformance cases pin it (they pass). (2) The error check is lazy behind a thunk. (3) The invariant is enforced with unreachable, and the hand-built-state test is deleted. Splitting typesNamedBy/In into named-types.ts also clears guarantees.ts tsm exception. No new findings; validate on your side."

RISK:
- The `unreachable` in `errorTookPlace` turns a broken invariant into a crash, where P4d's code silently accepted the question. Instrumenting the corpus found no case, and three runs of the slow compiler sweeps hit none. A program the corpus lacks could still reach it.
- One slow run under load failed check-totality, cut-names and two revisions tests. Three reruns of those files passed 122/122 each. The lead reports cut-names over its 120 s limit at the task base too. Timed back to back under
  the lock, its 300 unseeded draws took 35, 52 and 46 s at the base and 50, 70 and 35 s on p8a:
  the ranges overlap, so the variance is the draws', not a change of p8a's. The flake is the
  base's, and unseeded.

## Reopen: the invariant broken by a field of the error type

SHIPPED (b89f14c23):
- **The missed case:** the full verify after p9 reached `errorTookPlace`'s `unreachable` in `revisions-1.sweep`. The run was over `04-types/06-type-aliases/invalid-case-meanings.ista`, with `String` renamed to `StringZ`. There, `case { tag: infer K }` met `Tagged`, whose field `tag` is of the error type.
  - The error stood in a field the shape reads, not in the subject's own type, so the alternative-level check couldn't see it.
  - The relation (`exactly` on the entry) met the error and bound nothing.
- **Cause and fix:** an error the subject holds is met by the relation that reads it, at any depth, so that relation is where the fact is known. `exactly`, inclusion's `collect` and `shapeJudged` now bind the variables they would have bound to the error type, through one `bindToError` in `matching.ts`.
  - The alternative level keeps only errors in the condition (`Nope<Int or None>`), where the error took the place of the types that would have named the variables.
  - The invariant's check is tighter: it no longer accepts an error in the subject's own type.
- **Test:** `08-generics-and-traits/05-type-conditions/invalid-field-naming-nothing.ista` pins an open and a nested shape entry over a field naming nothing. It threw the `unreachable` before the fix. Replaying the sweep's counterexample answers incrementally as afresh.
- **Runs:**
  - quick conformance, compiler, std and computed: 7704 passed;
  - slow `src/compiler` and `src/editor/language-service`, under the lock: 3653 passed.

DEBT FILED: (p8a reopen) a declared struct whose field names nothing gets 5134 after 4000 from a `{ tag: _ }` bound. QA found it identical at the p8a base. Lead to triage.

QA: ruvogi (r71), recheck, verbatim: "I recorded `herd verdict p8a approve` after re-examining `b89f14c23` and the merge `7d297b6f4`. Fast checks: typecheck, cohesion, knip, depcruise and citations are clean. The quick suite passed with 476 files and 10511 tests. That includes the new conformance file `invalid-field-naming-nothing.ista` and the earlier `Pair<Nope, String>` cases. Open debt: … I ran it at both HEAD and base `9ec05b456`, and the output is identical. So this phase didn't introduce it, and it stays with the lead to triage. Previous notes still stand: The policy is still split between the judge and `parameter-bounds`, so 'one home' is only partly met. `bindToError` writes into the matching state during a probe, which sits uneasily with the 'probes do not mutate' rule. Neither is a spec violation I could reproduce."

REVIEW: zodimo (r70), recheck, verbatim: "P8a recheck: approve. b89f14c moves the error binding to where a relation meets the error (exactly, collect, shapeJudged) through one bindToError. The unreachable invariant now only covers errors in the condition, and the new conformance case pins nested and open shape entries. The merge and the bail commits do not touch P8a code. Nits, not blocking: (1) ownConditionsJudged still has its own 'bind every waiting variable to errorType' loop next to bindToError; it could go through bindToError. (2) meets/index.ts is now exactly 400 lines, so the next edit splits it. On the reopened debt …: the reporting rule asks mentionsError(argument), which cannot see into a declared struct field. The robust check is on the shortfall: whether the type it lacks at mentions an error, not the argument."

RISK:
- `bindToError` writes in a probe: `probed` undoes every binding an attempt made, so a probe still leaves nothing behind.
- Both nits are left as they are, so the approvals stay current. `meets/index.ts` stands at 400 lines.

## Reopen, triage: the field-of-error cascade, and reviewer nit 1

SHIPPED (f80cb146a):
- **The debt is paid.** A bound unmet beside an error is no longer reported when the error is in a field: the reporting rule asks where the argument falls short (`fallsShortAtError`, `resolution/conformance/shortfalls/standing.ts`), no longer whether the argument itself mentions an error. The places it looks are the subject, the part a trait was asked of, and each nested field or associated type.
  - `invalid-field-naming-nothing.ista` gains `tagged(t)` and `nested(n)`. Both gave 5134 after the 4000 before the fix; both give the 4000 alone after it.
  - The walk over a shortfall's nested parts has one home, `nestedShortfalls`, now with the type each part was judged of. `endlessIn` shares it, and its copy in `witness-outcomes.ts` is gone.
- **Nit 1 is taken.** `ownConditionsJudged` now binds through `bindToError`. Its parameter object (`variables`, `patterns`, `conditions`) keeps `matching.ts` at 10 exports. `meets/index.ts` is at 397 lines.
- **Runs:**
  - quick conformance, compiler, std and computed: 7704 passed;
  - slow `src/compiler` and `src/editor/language-service`, under the lock: 3653 passed;
  - typecheck, lint, cohesion, knip, citations and depcruise are clean.

DEBT FILED: none; the "p8a reopen" line is ticked.

REVIEW: zodimo (r70), verbatim: "P8a recheck: approve. f80cb14 does what was suggested. The reporting rule now reads the shortfall (fallsShortAtError: the subject, an unmetTrait type, or a nested entry or associated type), so an error inside a declared struct field stays unreported, and the new taggedCall/nestedCall conformance cases pin it. nestedShortfalls has one home that endlessIn shares, and the old duplicate in witness-outcomes is gone. My earlier nit is fixed too: ownConditionsJudged now binds through bindToError. No new findings."

QA: ruvogi (r71), verbatim: "I recorded `herd verdict p8a approve` after re-examining `f80cb146a`. The debt is fixed: the reporting rule now asks where the argument falls short (`fallsShortAtError`), not whether the argument itself mentions an error. The struct-field case (`tagged(t)` with `tag: Nope`) now gives only the 4000. New cases covered: `invalid-field-naming-nothing.ista` adds `tagged(t)` and a nested `nested(n)` call. Checks: typecheck, cohesion, knip, depcruise and citations are clean. The quick suite passed with 476 files and 10511 tests. No over-suppression found: the rule looks only at the type each shortfall was judged of, so an unrelated unmet bound beside an error field (such as `b: Int` against `String`) still gets reported. I read the code for this and did not run a case. The earlier notes still stand: the policy is split between the judge and `parameter-bounds`, and `bindToError` writes state during a probe. Neither is a spec violation I could reproduce."
