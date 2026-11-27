---
description: cohesion triage of the checker's types/, resolution/ and rules/ (scan docs/work/cohesion/report.txt at 2be83dce4) — a verdict per misplaced-export hit, sub-folder groupings for the crowded folders, splits or exemptions for the wide files, and the tsm.json entries they need; read before phasing the second cohesion reorganization of those folders
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [cohesion, refactor, research, checker, tsm]
probed_commit: 2be83dce4
---

## Brief

WHY THIS RESEARCH EXISTS
We are planning a second cohesion reorganization of the istalang repo (/Users/arash/Projects/istalang, main at 2be83dce4), plus a `tsm.json` that encodes the triage so `tsm cohesion --check` can run inside `npm run verify` and fail the build on any new violation. That means every hit in the scan must end as either FIXED (moved/merged/split/regrouped) or ENCODED (a `--root`, `--contract` or `--max-entries-for` entry in tsm.json with a stated reason). The tech-lead will turn your findings into phases; implementers will read your report verbatim, so give evidence (paths, symbol names, user lists), not vibes.

INPUTS
- The scan: docs/work/cohesion/report.txt (run with --exclude for *.test.ts, *.test-kit.ts, *.sweep.ts, *.sweep.test.ts; --root src/cli/cli.ts and src/editor/lsp/server.ts; whole project). Sections: misplaced exports (grouped by the "home" folder holding all users), crowded folders (>10 entries), wide files (>10 exports). No long files.
- The previous reorganization and its triage: docs/work/done/cohesion/README.md (triage kinds, what remained) and docs/work/done/cohesion/plan.md §1 (hits that stay, by kind) and folders-plan.md. Reuse that triage vocabulary; don't re-litigate decisions recorded there unless the code changed.
- docs/arch/architecture.md (Layers, Phase contracts, Seams, Registries — it's large; read by section with `rg -n '^#+ '`), AGENTS.md, .dependency-cruiser.mjs (layer allow-list; a move must not break it or create a cycle).
- Read ~/.claude/skills/clean-dev/SKILL.md first: cohesion by feature, DRY, no double standards, SRP drive your verdicts.
- Use the `tsm` CLI (ts-refactor skill: ~/.claude/skills/ts-refactor/SKILL.md) for queries: `tsm refs`, `tsm importers`, `tsm imports`, `tsm block`, `tsm docs`, `tsm callers`. Batch questions; each call loads the project (seconds). Do NOT rerun a whole-project `tsm cohesion` (100 s); the saved report is the input. You may run `tsm cycles` once if needed.

TOOL FLAGS AVAILABLE FOR ENCODING (tsm cohesion)
--root <glob> (composition roots: their imports don't decide a home), --contract <glob> (shared-contract files: their exports are never misplaced), --max-entries-for '<folder glob>=<n>', --max-loose-files(-for), --exclude. There is NO per-file override for --max-exports (wide files must be split, or we must raise the global limit, or ask the tsm maintainer for a `--max-exports-for`; say which per file).

YOUR SCOPE
Misplaced-export homes under src/compiler/checker/types/, checker/resolution/, checker/rules/ (all sub-folders). Crowded folders and wide files located under those same folders (e.g. types/type, types/inference, types/written, rules/lifetimes, rules/lifetimes/analysis, rules/flow/build).

WHAT TO PRODUCE, per hit in scope
1. Misplaced exports (each declaring-file line under a home): verdict, one of
   - MOVE <file or symbols> → <path> (say whole file vs symbols; name any private helpers that must travel; check the move keeps .dependency-cruiser layers and creates no cycle);
   - MERGE into <file> / SPLIT <file> into <files> when a move alone leaves a split concern;
   - ENCODE root:<glob> (the users are a coordinator/registry/entry; name it), contract:<glob> (a consumer-agnostic contract/vocabulary), with one-line reason;
   - KEEP-AS-IS is not allowed unless it is covered by an ENCODE entry — the build check fails otherwise. If a hit is a "one function of a cohesive module" / "engine used by one construct" / "lowest layer serving all users" keep, say which ENCODE makes it pass, or propose a restructure that makes it pass, or flag it as NEEDS-DECISION with the options.
2. Crowded folders in scope: a concrete sub-folder grouping (folder names, which entries go where, by feature/construct), or an exception max-entries-for with reason.
3. Wide files in scope: a concrete split (new file names, which exports each gets, why each answers one reason to change), or why it is a vocabulary/contract that should be exempt (and how).
4. Cleanup found in passing (no dedicated hunt): DRY violations, two ways to do one thing, dead exports, misleading names, banners that lie. Evidence only.
5. Proposed tsm.json entries for your scope (exact globs).
6. Risks: cycles, depcruise rules that need edits, files >400 lines after a merge (AGENTS.md cap), docs/reuse/*.md lines that a move would make stale.

CONSTRAINTS
- Read-only on the repo except your one output file. No code edits, no git operations.
- Output file: /Users/arash/Projects/istalang/docs/work/cohesion/research-raw/checker-b.md . Start it with YAML front-matter (description: what it covers and when to read it; owner: tech-lead; status: active; applies_to: istalang; last_verified/last_updated: 2026-11-27; tags; probed_commit: 2be83dce4), then a "## Brief" section containing this brief verbatim, then your report. Group by home folder, tables preferred, terse.
- Reply to me with a ≤15-line summary: counts by verdict, the NEEDS-DECISION items, and the biggest structural proposals.

## Report

Paths below drop `src/compiler/checker/`. "Home" is the scan's folder holding every user; a file anywhere under it passes. Evidence (users per export, imports) came from one `tsm run` codemod over the 70 declaring files (`tsm refs` per export, tests excluded) plus `tsm importers`/`tsm block`.

### 0. Summary and the two decisions

87 declaring-file lines (105 exports) under the homes in scope:

| Verdict | Lines | Exports |
| --- | --- | --- |
| MOVE / MERGE / SPLIT (fixed) | 27 | 34 |
| ENCODE `contract` (surface/, contexts/, syntax/, foundation/, binder/entities.ts, the type representation, the algebra's surface, type-text) | 33 | 39 |
| NEEDS-DECISION D1 (one function of a cohesive module / lowest layer serving its users) | 27 | 32 |

**D1 — how to encode "one function of a cohesive module".** `--root`/`--contract` can't say it: the users of these exports are ordinary modules, and the declaring files are engines, not contracts. Judged by file instead of by export (the deepest folder holding every user of every export of the file), all 27 D1 lines pass: every D1 file's users already span its own folder or more (computed for each file; e.g. `resolution/calls/places.ts` is used by `constructs/` and `resolution/`, so its home is `checker/`). Options:
- (a) **recommended:** ask the tsm maintainer for `--module <glob>` (repeatable, in `tsm.json` with a reason per entry): a listed file is judged as one module, by the union of its exports' users. It encodes exactly the prior triage's "one function of a cohesive module" and "lowest layer serving all users" kinds, file by file.
- (b) works today: list the same files under `contract`. Same effect, wrong label (`places.ts`, `join.ts` are no contracts), and a later truly misplaced export in them goes unflagged under either option.
- (c) move each function to its user: splits each rule in two (rejected by the prior triage, still true for these files).

**D2 — wide files that are one vocabulary.** There is no per-file `--max-exports`. 11 wide files in scope are single vocabularies (list in §3). Options: (a) **recommended:** ask for `--max-exports-for '<glob>=<n>'`, mirroring `--max-entries-for` (one shape for both size exceptions); (b) raise the global `--max-exports` to 45 (hides every other wide file); (c) split them by technical role (types vs functions), which clean-dev's cohesion rule argues against.

Biggest structural proposals: `types/inference/system/` absorbs the system's own operations (relate/equal/through-parts, bounds/binding/notes, fixing-toward, the system half of system-reading); `types/type/` (21 entries) regroups into `functions/ fields/ forms/ computed/ primitives/ nominals/` after `function-types.ts`, `primitives.ts` and `well-known.ts` split; `resolution/choosing/` and `resolution/conformance/` get feature sub-folders; `surface/reach.ts` leaves the surface for `rules/expansion/`.

### 1. Misplaced exports, by home

Legend: D1 = keep + encode per decision D1 (file named is the `--module` / fallback `contract` entry). Moves list private helpers that travel.

#### resolution/ (2)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `surface/resolved-call.ts` → `callCandidate` | calls/resolve/index, choosing/calls-made | ENCODE contract `surface/**` (builds the surface's `CallCandidate`) |
| `types/inference/variables.ts` → `isPlaceholder` | calls/resolve/explanations, choosing/applicability | D1 `types/inference/variables.ts`. Alt: the predicate reads `Variable.origin`, so its lowest legal home is beside `variableOf` in `types/type/index.ts` (placeholders are made in `rules/placeholders.ts`, above resolution, so not there). See §4 DRY note. |

#### resolution/applying/ (2)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `resolution/choosing/call-arguments.ts` → `takesNarrowed` | applying/argument-fit.ts only | MOVE symbol → `resolution/applying/argument-fit.ts` (private; 148 lines). Same layer, no cycle. Shrinks the call-arguments vocabulary to what its banner says it is. |
| `resolution/conformance/trait-calls.ts` → `closedThroughMembers` | applying/applied-call.ts | MOVE whole file → `resolution/applying/trait-calls.ts`. File's users: applied-call, choosing/member-meaning (home resolution/, still satisfied). It is how a call through a union's trait is closed, i.e. applied. Same layer; nothing in conformance imports it. Banner path `../applying/applied-call.ts` → `applied-call.ts`. |

#### resolution/calls/ (5)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `types/algebra/questions.ts` → `holdsOneValue` | calls/equality.ts | ENCODE contract `types/algebra/questions.ts` (the algebra's questions, asked by any layer above) |
| `types/traits/fields/writes.ts` → `fieldWriteOf`, `itemWriteOf` (+ `PartWrite`) | calls/places.ts only (whole file) | MOVE whole file → `resolution/calls/part-writes.ts` (+ its test). Banner already says "which only a changed place asks (resolution/calls/places.ts)". Not merged: places.ts is 375 lines. Imports (contexts, surface/checked-field, type/*, traits/fields/field-reads) are all legal from resolution/calls. |
| `syntax/expressions/operators.ts` → `CallingBinaryOperator`, `CallingUnaryOperator` | calls/operators.ts | ENCODE contract `src/compiler/syntax/**` (compiler brief) |

#### resolution/calls/resolve/ (4)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `resolution/calls/places.ts` → `changeReceiver` | resolve/index.ts | D1 `resolution/calls/places.ts` (3-line entry of the places rule; moving it splits the rule) |
| `resolution/choosing/binding.ts` → `bindWrittenSoFar` | resolve/written-expectations.ts | D1 `resolution/choosing/binding.ts` (banner: "the one rule" every binding uses; the partial mode belongs to it) |
| `surface/resolved-call.ts` → `isCalling` | resolve/explanations, resolve/index | ENCODE contract `surface/**` |
| `types/inference/variables.ts` → `mentionsOnlyPlaceholders` | resolve/index.ts | D1 `types/inference/variables.ts` (same decision as `isPlaceholder`; keep the two together) |

#### resolution/choosing/ (6)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `resolution/conformance/parameter-bounds.ts` → `foundMeetBounds` | choosing/choice, choosing/receivers | D1 `…/parameter-bounds.ts` (banner names `foundMeetBounds` as one of the places bounds are judged, "in one place") |
| `resolution/conformance/union-traits.ts` → `traitCallsOn` | choosing/candidates | D1 `…/union-traits.ts` |
| `surface/checked-field.ts` → `variantFieldOf` | choosing/member-meaning | ENCODE contract `surface/**` |
| `types/fitting/fit/reshaping.ts` → `reshapes` (whole file, 28 lines) | choosing/tie-breaking only | MERGE into `resolution/choosing/tie-breaking.ts` (139 lines); `reshapingKinds` travels. The code changed since the prior triage kept `reshapes` in fit: it is its own file now, whose banner says "only choosing among overloads asks it". Tie-breaking already imports fit's `Fit`. |
| `types/traits/known-requirements.ts` → `requirementsOn` | choosing/candidates (file also: conformance/conformance → `constraintRequirements`) | MOVE whole file → `resolution/conformance/known-requirements.ts` (file home resolution/; imports traits/constraints, known-constraints, parts — legal). Also −1 entry in crowded `traits/`. |
| `types/type/function-types.ts` → `isFunctionTyped` | choosing/binding only | MOVE symbol → `resolution/choosing/binding.ts` (private; doc: "as a parameter a trailing lambda fills must be", binding's rule). Part of the function-types split (§3). |

#### resolution/conformance/ (8)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `contexts/use-site.ts` → `meetingEveryBoundAt`, `silent` | conformance, derived-traits, shortfalls/ | ENCODE contract `contexts/**` |
| `resolution/applying/call-kinds.ts` → `leastMarkMaking` | conformance/declared-witness | D1 `…/call-kinds.ts` (the call rule; shares private `markMaking`) |
| `resolution/choosing/candidates.ts` → `witnessCandidates`, `fieldGetterCandidates` | declared-witness, met-instantiations/ | D1 `…/candidates.ts` (after its split, §3: `candidates/witnesses.ts`) |
| `types/fitting/member-arguments.ts` → `standsForMember` | conformance/parameter-bounds | D1 `…/member-arguments.ts` (banner: "an argument is checked here"; `isOneMember` is the rule both read) |
| `types/traits/constraints.ts` → `requirementParts` | conformance/parameter-bounds | D1 `…/constraints.ts` (after split: `traits/constraints/required-members.ts`) |
| `types/traits/data-kind.ts` → `lackedKind` | conformance/derived-traits | D1 `…/data-kind.ts` |

#### resolution/conformance/met-instantiations/ (1)

- `types/fitting/fit/index.ts` → `constraintFits` (user: met-instantiations/index): D1 `types/fitting/fit/index.ts` (fitting's API; checkerSurface-listed).

#### resolution/type-matches/ (1)

- `types/written/type-match.ts` → `labelOf` (user: type-matches.ts only): MOVE symbol → `resolution/type-matches/type-matches.ts` (private; needs `nominalType`). Also takes type-match.ts from 11 to 10 exports. Risk: type-matches.ts is already 464 lines (§6).

#### rules/ (9)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `surface/checked-body.ts` → `childrenRunning` | kinds/, testing.ts | ENCODE contract `surface/**` |
| `surface/constant-form.ts` → `literalForm` | computation/, flow/ | ENCODE contract `surface/**` |
| `surface/host-externs.ts` → `isHostType` | boundary/, disposal/, testing.ts | ENCODE contract `surface/**` |
| `surface/reach.ts` → `reachedCalls` (whole file) | rules/expansion/functions, rules/parametricity/opaque-parameters | MOVE whole file → `rules/expansion/reach.ts`. Not a surface: absent from depcruise `checkerSurface`, no importer outside the checker. Banner: "The expansion rule judges a function by what it reaches". Imports surface/{resolved-call,wait-calls}, types/* — legal from rules. Follow-on (home surface/, checker-a): `types/properties/value-walk.ts#heldTypes` (only user reach.ts) MOVE into reach.ts, private. |
| `types/properties/handles.ts` → `isHandleType` | lifetimes/ ×3, testing.ts | D1 `types/properties/handles.ts` (the handle predicate itself; 35-line vocabulary) |
| `syntax/declarations/field-defaults.ts` → `functionsOf` | expansion/, lifetimes/, testing.ts | ENCODE contract `syntax/**` |
| `syntax/statements/readings.ts` → `droppedName`, `tailNodeOf` | agreement.ts, disposal/, flow/ | ENCODE contract `syntax/**` |
| `src/foundation/structures/equality.ts` → `sameMembers` | expansion/, narrowing/, parametricity/, testing.ts | ENCODE contract `src/foundation/**` (compiler brief) |

#### rules/boundary/ (4)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `resolution/conformance/declared-witness.ts` → `declaresWitness` | json-forms | D1 `…/declared-witness.ts` |
| `resolution/conformance/default-witness.ts` → `defaultWitness` | json-forms | D1 `…/default-witness.ts` (banner: one home "wherever it is used") |
| `types/traits/sendability.ts` → `isSendable` | host-boundary | D1 `…/sendability.ts` |
| `src/foundation/language/well-known/codecs.ts` → `CodecName` | json-forms | ENCODE contract `src/foundation/**` |

#### rules/computation/ (1), rules/expansion/ (1), rules/flow/build/ (2), rules/narrowing/ (3)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `surface/constant-form.ts` → `formSemantics` | computation/forms, index | ENCODE contract `surface/**` |
| `src/foundation/structures/equality.ts` → `sameProperties` | expansion/ ×3 | ENCODE contract `src/foundation/**` |
| `surface/resolved-call.ts` → `argumentsInOrder` | flow/build/calls | ENCODE contract `surface/**` |
| `src/foundation/language/well-known/variants.ts` → `stepVariants` | flow/build/loops | ENCODE contract `src/foundation/**` |
| `contexts/narrowing.ts` → `ValuePath` | narrowing/ ×4 | ENCODE contract `contexts/**` |
| `types/algebra/index.ts` → `membersHolding` | narrowing/index | ENCODE contract `types/algebra/index.ts` (checkerSurface: "The algebra's surface") |
| `syntax/tree/positions.ts` → `precedes` | narrowing/index | ENCODE contract `syntax/**` |

#### rules/disposal/ (2)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `resolution/applying/silent-choice.ts` → `silentCall` | disposal.ts | D1 `…/silent-choice.ts` (banner lists its three callers: dispose, json-forms, literal-fields) |
| `types/properties/value-walk.ts` → `heldType` | must-use.ts only | MOVE symbol → `rules/disposal/must-use.ts` (private; uses only exported `heldView`, `foldValue`, `ValueView`, `HeldReader`, `membersOf`). Rule: value-walk keeps the walk and the views (part readers); each property's fold lives with the property, as its banner says ("each property says only what a part says itself"). |

#### rules/kinds/ (2), rules/lifetimes/ (1), rules/parametricity/ (1)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `types/properties/value-kinds.ts` → `partsDecidedBy` | kinds/data-kinds | D1 `…/value-kinds.ts` ("a value's data kind, in one home") |
| `types/traits/data-kind.ts` → `mayBeOfKind` | kinds/data-kinds | D1 `…/data-kind.ts` |
| `types/traits/sendability.ts` → `relevanceOf` | lifetimes/facts | D1 `…/sendability.ts` (banner: "every reader takes that answer, the lifetime rule's relevance included") |
| `types/properties/value-walk.ts` → `laidOutView` | parametricity/opaque-types | D1 `…/value-walk.ts`: a view, sharing private `checkedFieldTypes`/`none` with `heldView`; moving it would export them. |

#### rules/lifetimes/analysis/ (4)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `rules/flow/solve.ts` → `reachedBlocks` | analysis/index | D1 `rules/flow/solve.ts` (a reading of `runForward`, the solver's) |
| `rules/lifetimes/composition.ts` → `instantiated`, `boundBy` | analysis/calls, analysis/dispatched | D1 `…/composition.ts` ("summaries composed"; `joinedSummaries` also serves `declared.ts`) |
| `rules/lifetimes/input.ts` → `InputPair` | analysis/body.ts only | MOVE → `analysis/body.ts` (private), or better replace with `Pick<Requirement, 'holder' \| 'value'>` (summary.ts's `Requirement` has the same two fields; §4). |

#### types/ (1), types/type/ (1)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `src/compiler/binder/entities.ts` → `namesTrait` | traits/, written/ | ENCODE contract (compiler brief) |
| `src/foundation/language/well-known/index.ts` → `Sendability` | type/function-types, type/primitives | ENCODE contract `src/foundation/**` |

#### types/algebra/ (4)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `types/identity/recursive-types.ts` → `closeRecursive` (+ `rebuiltFrom`, `RecursiveGroup`) | algebra/recursion.ts only (whole file) | MOVE whole file → `types/algebra/recursion/closing.ts`, with `algebra/recursion.ts` → `algebra/recursion/index.ts`. recursion.ts's banner: "Construction builds a recursive type through this, never by closing its group directly" — the folder makes that gateway structural. Layer-legal (imports only type/ and identity/; no identity file imports it). Fixpoint checked: `recursive-terms` keeps user `identity/type-keys`; `term-signatures` keeps `recursive-terms`; `type/computed-reduction` keeps `parts/type-parts`. Drop the dead `types/identity/recursive-types.ts` entry from depcruise `checkerSurface` (no importer outside the checker). |
| `types/type/answers.ts` → `negatedAnswer`, `someAsked` | algebra/ ×3 | ENCODE contract `types/type/**` (one Kleene vocabulary the seam answers with) |
| `types/type/primitives.ts` → `holdsOneValueByForm` (+ `holdsOneValueAs`) | algebra/inclusion, algebra/questions only | MOVE both → `types/algebra/questions.ts`, beside `holdsOneValue` (the "holds one value" question in one home; questions.ts already calls `holdsOneValueAs`). inclusion.ts already imports questions.ts: no cycle. 180 + 27 lines. |

#### types/fitting/ (3)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `types/algebra/index.ts` → `presentPart` | fitting/unwrapped | ENCODE contract `types/algebra/index.ts` |
| `types/marks/function-kinds.ts` → `kindHolderName` | fitting/member-arguments only | MOVE symbol → `types/fitting/member-arguments.ts`; private `declaringOf` travels (its only caller). Message wording for the one diagnostic using it. |
| `types/type/function-types.ts` → `resultFitOf` | fitting/conversion-parts, fit/parts | MOVE `resultFitOf`, `ResultFit`, `resolvedInto` (also used by choosing/named-functions), private `sameMode` → `types/fitting/conversion-parts.ts` (267 lines; the result's child conversion). No cycle: conversion-parts imports nothing in fit/ (after paired-parts moves into fit/, conversion-parts → fit/paired-parts and fit/parts → conversion-parts; paired-parts imports neither). |

#### types/fitting/fit/ (6)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `types/fitting/numeric/diagnostics.ts` → `numericMisfit` | fit/index | MOVE folder `types/fitting/numeric/` → `types/fitting/fit/numeric/` (numeric construction is one of fitting's implicit conversions). Fixes both numeric lines; other users (rules/agreement, surface/equality-fit, constant-form, constructs/patterns/*, calls/equality) have home checker/. −1 entry in `fitting/`. |
| `types/fitting/numeric/index.ts` → `numericFit` | fit/index | (same move) |
| `types/text/type-text.ts` → `typeTextsTogether` | fit/index | ENCODE contract `types/text/type-text.ts` (how every phase prints a type; 83 users incl. editor) |
| `types/type/field-projections.ts` → `StructuralProjection` | fit/index | ENCODE contract `types/type/**` |
| `types/type/function-types.ts` → `madeAsync` | fit/made-async.ts only | MOVE symbol → `types/fitting/fit/made-async.ts` (29 lines; same name, same concern) |
| `types/type/paired-parts.ts` → `pairedFitParts` | fit/parts | MOVE whole file → `types/fitting/fit/paired-parts.ts`. All its users are ≥ fitting (fit/*, fitting/as-is, conversion-parts, inference/{equal,relate,aggregate-agreement}, resolution/type-matches/type-match-patterns); inference already imports fit/parts, fit/any-entry. −1 entry in crowded `type/`. |

#### types/identity/ (1)

- `types/type/union-members.ts` → `normalizedMembers` (+ `MemberReading`) (users: identity/identity, identity/recursive-terms only; whole file): MOVE whole file → `types/identity/union-members.ts` (imports only type/). −1 entry in `type/`.

#### types/inference/ (3)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `types/parts/literal-types.ts` → `literalTypeWhileInferring` | inference/infer | D1 `…/parts/literal-types.ts` (banner: "since checking an expression and inferring a type argument both build the type here") |
| `types/parts/type-parts.ts` → `waitsOnFinding` | inference/{equal,relate,through-parts} | MOVE symbol → `types/inference/system/relating/through-parts.ts` (after the relate group moves; it is inference's Rule 2 over type-parts' `reducesOnceKnown`/`openKeysIn`). |
| `types/type/answers.ts` → `isPending` | inference/notes | ENCODE contract `types/type/**` |

#### types/inference/system/ (18) — the system's operations move in

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `types/fitting/join.ts` → `joiningOf` | system/index | D1 `types/fitting/join.ts` (the one join; this is how it reads `Fitting`) |
| `types/inference/binding.ts` → `VariableBinding` (whole file) | system/index, system/rules | MOVE → `system/bounding/binding.ts`. Fixpoint: `bounds.ts` (users binding, system/index, rules, uses) and `notes.ts` (binding, system/index) then serve only system/ → MOVE both → `system/bounding/`. `fillings.ts` keeps `settled-bounds` → stays outside system. |
| `types/inference/fixing-toward.ts` (whole) | system/fixing | MERGE into `system/fixing.ts` (126 + 94 lines; banner: "fixing proposes and the system fixes"); its imports are already fixing.ts's. |
| `types/inference/matching.ts` → `relatingMatch` | system/rules | MOVE symbol → `system/rules.ts` (private; reads `expectedMatch`, `BoundRole`) |
| `types/inference/relate.ts` → `convertsIntoAny` (file: only user system/rules) | system/rules | MOVE `relate.ts` → `system/relating/relate.ts`. Fixpoint: `equal.ts` (relate, system/rules) and `through-parts.ts` (equal, relate) → `system/relating/`. system/rules.ts's banner already calls them "the system's own operations". |
| `types/inference/settle.ts` → `settleAll`, `expectedChoiceOf` | system/{index,solution,fixing} | D1 `…/settle.ts` (one settling policy; `Settling`/`SettlingView` are read across the checker) |
| `types/inference/system-reading.ts` → `abandonedFrom`, `fixedByBounds`, `solvedIn`, `defaultsIn`, `settledBefore`, `atTopOf`, `settledAmong` | system/* | SPLIT: new `system/reading.ts` takes those 7 + `fixedSubstitution`, `settlingViewOf`, `tentativeSubstitution` (system-only once fixing-toward merges) = 10 exports; root keeps `SystemReading`, `tentativeOf`, `tentativeIn`, `openIn`, `waitsOn`, `fixedIn`, `expectationOf`, `unboundVariablesIn`, `takesShape`, `shapeTaking` = 10, and exports private `reachedFrom` (shared by `waitsOn` and the moved `abandonedFrom`/`defaultsIn`). Fixes width (20) and length (439). |
| `types/inference/variable-bounds.ts` → `fixedBound`, `usesIn`, `freshLiteralsIn` | system/index, system/uses | D1 `…/variable-bounds.ts` (the bounds vocabulary; `Bound`, `BoundUse` used by wiring/ too) |
| `src/foundation/structures/revision-memo.ts` → `RevisionMemo` (whole) | system/index | ENCODE contract `src/foundation/**` (a generic structure, structures/'s charter) |

#### types/parts/ (1), types/traits/ (1), types/variance/ (2), types/written/ (3)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `types/type/alias-uses.ts` → `mappedAsWritten` | parts/substitution, parts/type-parts | ENCODE contract `types/type/**` |
| `types/algebra/questions.ts` → `relatedAt` | traits/constraint-implication | ENCODE contract `types/algebra/questions.ts` |
| `types/type/variance-lattice.ts` → `joined`, `composed` | variance/usage-walk, variance/variance | ENCODE contract `types/type/**` (one 47-line lattice; `Variance`/`Usage` must stay in type/ for type-rules and form-variance) |
| `types/type/computed-types.ts` → `ownAssociatedType` | written/ ×3 | ENCODE contract `types/type/**` |
| `types/type/function-types.ts` → `sendOf`, `fnType` | written/resolve-type, written/entity-types | ENCODE contract `types/type/**` (constructors over `functionType`, banner: "built by one constructor"). After the split `sendOf` lives in `type/functions/qualifiers.ts`. |

#### types/traits/fields/ (2)

| Declaring file → export | Users | Verdict |
| --- | --- | --- |
| `types/traits/common-entry-rules.ts` → `commonRules` | fields/field-bounds | MOVE whole file → `types/traits/fields/common-entry-rules.ts` (its other export `rulesImply` serves conformance/shortfalls: home checker/, still fine). −1 entry in `traits/`. |
| `types/traits/struct-keys.ts` → `rowKeys` | fields/field-types, fields/mapped-fields | MOVE whole file → `types/traits/fields/struct-keys.ts` (keyof, `S[K]`, mapped struct types: the fields family; banner already points at `fields/field-types.ts`). Same layer; outside users unchanged in kind. −1 entry in `traits/`. |

### 2. Crowded folders in scope

Each grouping keeps sub-folders inside their depcruise layer (a layer's regex is a folder prefix). Before committing a grouping, run `tsm imports <folder>` and make sure no two sibling sub-folders import each other.

| Folder (entries) | Proposal |
| --- | --- |
| `types/` (12) | ENCODE `--max-entries-for 'src/compiler/checker/types=12'`: each sub-folder is a declared layer (`typeModelLayers` + `inference` + `traits` in `.dependency-cruiser.mjs`); the folder is the layer list. Optional −1: merge `variance/` (2 files) into `properties/` (variance sits right below properties in the list; nothing between them). |
| `types/type/` (21) | After §1 moves (−union-members, −paired-parts) and the §3 splits: root `index.ts alias-uses.ts answers.ts type-rules.ts` + `functions/` (index ← function-types, qualifiers ← new, futures ← new, mark-orders) + `fields/` (field-order, field-defaults, field-projections, struct-constraint-model) + `forms/` (type-children, form-variance, variance-lattice, value-guarantees) + `computed/` (index ← computed-types, computed-reduction) + `primitives/` (index ← primitives, literals ← new, tuples ← new) + `nominals/` (well-known, handle-declarations) = 10. Churn: primitives (203 importers), computed-types (90), function-types (42), well-known (46), ~12 `checkerSurface` paths, ~20 docs/reuse lines (`tsm move` rewrites). Lower-churn alternative: keep primitives/computed at root and ENCODE `types/type=<n>`. |
| `types/inference/` (20) | root `infer complete variables matching variable-bounds system-reading numeric-preferences shape-expectations` + `settling/` (settle, settled-bounds, aggregate-agreement, fillings) + `system/` = 10. `system/` = `index variable-table solution uses rules fixing(⊕ fixing-toward) reading(new)` + `bounding/` (binding, bounds, notes) + `relating/` (relate, equal, through-parts) = 9. Folder directions: system/ → settling/ → root, never back. |
| `types/written/` (17) | root `resolve-type type-arguments any-grouping written written-literals` + `names/` (entity-types, named-types, named-paths, static-owners ← new) + `patterns/` (pattern-types, pattern-forms, named-selection) + `keys/` (key-types, literal-key, declared-fields, field-visibility) + `matches/` (type-match, written-matches) = 9. Update `checkerSurface` (named-types, pattern-types, any-grouping). |
| `types/algebra/` (15, 16 with closing) | root `index questions inclusion layout keys algebra-rules` + `emptiness/` (emptiness, components, basic-sets, descriptors, measures) + `patterns/` (constructors-of, coverage, samples: what exhaustiveness and pattern messages read) + `recursion/` (index ← recursion, closing ← identity/recursive-types) = 9. |
| `types/traits/` (15) | After §1 (−common-entry-rules, −struct-keys to fields/, −known-requirements to resolution/) 12 left: root `associated-types constraint-implication known-constraints member-bounds object-safety` + `constraints/` (index ← constraints, required-members ← new, struct-constraints, any-types) + `derived/` (data-kind, sendability, disposable: traits derived, never declared) + `fields/` = 8. |
| `resolution/choosing/` (15) | root `choice calls-made named-functions` + `binding/` (binding, call-arguments, packs, applicability) + `candidates/` (index ← candidates, witnesses ← split, argument-homes, named-candidates) + `members/` (member-meaning, keyed-indexes, receivers, receiver-candidates ← split) + `ranking/` (specificity, tie-breaking ⊕ reshaping) = 7. `binding.ts` is in `checkerSurface` (editor's presenting.ts): update the path. |
| `resolution/conformance/` (16, +1 known-requirements) | root `conformance parameter-bounds trait-objects union-traits known-requirements` + `met-instantiations/` + `shortfalls/` + `witnesses/` (declared-witness, default-witness, meetings, witness-outcomes, root-goals) + `derived/` (derived-traits, never-traits) + `settling/` (admits, kind-settling) = 10. (trait-calls leaves for applying/.) |
| `rules/` (15) | `agreement/` (agreement, open-agreement) −1 → 14; then ENCODE `--max-entries-for 'src/compiler/checker/rules=14'`: one sub-folder per rule family (§-numbered), like `stdlib/`'s one folder per module. If checker-a moves `getters.ts`/`testing.ts`/`open-agreement.ts` out (they are flagged in its homes), lower the number to match. |
| `rules/lifetimes/` (20) | root `lifetimes input finding reports groups declared` + `analysis/` + `reach/` (reach-state, node-numbering, node-relation: already a type-only cycle, one concern) + `summaries/` (summary, composition, declaration-summaries, producer, dispatch, escaping) + `type-facts/` (facts, type-reach, externs, transients) = 10. |
| `rules/lifetimes/analysis/` (20) | root `index body operations summarize inputs unseen captures` + `calls/` (calls, bindings, direct-call, dispatched, given, invocation) + `state/` (flow-state, nodes, paths, places, value-change) + `cycles/` (cycles, reach-pairs) = 10. |
| `rules/flow/build/` (17) | root `index parts places implicit-calls loops statements variants` + `builder/` (flow-builder, flow-inputs, scopes: what every construct builds through; imports nothing else local) + `expressions/` (index ← expressions, literals, chains, member-values, calls, propagation, control) = 9. Checked against today's imports: only root `index.ts` and `statements.ts` import expressions/; expressions/* import root helpers and builder/. `loops` and `variants` stay at root (literals, calls, member-values and statements use them; loops imports variants). |

### 3. Wide files in scope

| File (exports) | Verdict |
| --- | --- |
| `types/type/index.ts` (45) | EXEMPT (D2, =45): the Type union, its variants and constructors; AGENTS "normalize at construction, in one place"; prior triage kept it. |
| `types/type/primitives.ts` (24) | SPLIT: `holdsOneValue*` → algebra (§1); `primitives/literals.ts` (literalType, literalText, isLiteralOrNone, isLiteralLike, literalBase, baseOf); `primitives/tuples.ts` (tupleType, tupleElements, singleElement); `markType`/`sendType` → `functions/mark-orders.ts` (the Mark/Sendability orders; verify no cycle with function-types). Leaves 11 named primitives (primitiveType, isPrimitive, expectsError, 8 constants) → EXEMPT (D2, =11). |
| `types/type/answers.ts` (20) | EXEMPT (D2, =20): one interned Kleene vocabulary; values and combinators change together when an answer kind is added. (Split alternative: values 10 / combinators 10.) |
| `types/type/function-types.ts` (20) | SPLIT → `type/functions/`: `qualifiers.ts` (plainSend, inertSend, sendableSend, sendOf, isSendableFunction, modifiersOf + private sendabilityOf; lines 44–90 of today's file), `futures.ts` (AwaitedType, Futures + well-known's futureOf, awaitedOf, resolvedThrough, outcomeOf, futuresOf); `madeAsync` → fit/made-async, `resultFitOf`/`ResultFit`/`resolvedInto` → fitting/conversion-parts, `isFunctionTyped` → choosing/binding (§1). `index.ts` keeps functionType, fnType, isPack, fillsPack, headResult, RestSlot, packRestSlot = 7. |
| `types/type/computed-types.ts` (19) | EXEMPT (D2, =19) as the computed-type variants (prior triage kept it). Split candidate if wanted: unfolding (unfoldRecursive, unfolded, outerLayoutOf, laidOutThrough, LaidOutType) → `computed/unfolding.ts`; leaves 14. |
| `types/inference/system-reading.ts` (20) | SPLIT 10/10 (§1, system/reading.ts). |
| `types/parts/type-parts.ts` (17) | SPLIT: −waitsOnFinding (§1); `parts/spellings.ts` (sameNormalFormSpelled, sameConstraintSpelled, unaliased); `parts/knowing.ts` (isKnown, reducesOnceKnown, awaitsInstantiation, layoutDecided); type-parts keeps mapChildren, mapParts, openKeysIn, nominalsIn, anyTypesIn, computedTypesIn, meetsIn, mentionsError, errorIn = 9. Verify memo caches each group needs (module-level WeakMaps travel with their only reader). |
| `types/traits/constraints.ts` (16) | SPLIT → `traits/constraints/`: `required-members.ts` (requiredFields, requiredFieldType, declaredFieldType, requiredTypes, requiredAssociatedTypes, requirementParts, RequirementParts = 7); index keeps 9. |
| `types/inference/variable-bounds.ts` (15) | EXEMPT (D2, =15): the bounds vocabulary (6 types + their readers); splitting types from readers is by role. |
| `types/algebra/index.ts` (14) | EXEMPT (D2, =14): the algebra's constructors' surface (checkerSurface). Candidate trims: `isTestedNow` (only user constructors-of) and `sampleOf` (only user exhaustiveness/shapes) toward `patterns/`. |
| `types/type/type-children.ts` (14) | SPLIT: `FunctionRole`, `FunctionSlots`, `functionSlots`, `orderedSlots` → `forms/form-variance.ts` (its banner: "every reader goes through formPositions (or childVariances, functionSlots)"; users form-variance, paired-parts). Leaves 10. `graphParts`/`graphPlaceOf`/`boundWithin` stay: `typeChildren` of a recursive type reads `graphParts`. |
| `types/written/pattern-types.ts` (14) | EXEMPT (D2, =14): one subject (prior triage). |
| `resolution/choosing/binding.ts` (13) | EXEMPT (D2, =13): "the one rule" (checkerSurface). |
| `resolution/choosing/candidates.ts` (13) | SPLIT → `choosing/candidates/`: index (topLevelCandidates, callCandidates, staticCandidates, staticCandidatesThrough, callableThrough, requirementCandidate, visibleTraits, Candidate = 8), `witnesses.ts` (witnessCandidates, fieldGetterCandidates), `members/receiver-candidates.ts` (receiverCandidates, receiverMembers, ReceiverMembers — only member-meaning uses them). Verify shared private helpers. |
| `resolution/conformance/witness-outcomes.ts` (13) | EXEMPT (D2, =13): the witness search's state vocabulary (prior triage). |
| `rules/lifetimes/summary.ts` (13) | EXEMPT (D2, =13): the summary vocabulary. |
| `types/fitting/fit/index.ts` (13) | EXEMPT (D2, =13): fitting's API (misfit was merged in by the prior plan, C12). |
| `types/marks/function-kinds.ts` (13) | SPLIT: −kindHolderName (§1); `marks/marks.ts` (isSimpleMark, kindAdmits, isOneKind, isMarkVariable, isMarkParameter, standsForOneKind, QualifierLookup); function-kinds keeps writtenKindOf, kindOfFunction, functionKindOf, namedMarkOf, KindLookup. Ends marks/ as a one-file folder. |
| `types/type/well-known.ts` (12) | SPLIT: futures half → `functions/futures.ts` (above); keeps 7. |
| `types/written/named-types.ts` (12) | SPLIT: `names/static-owners.ts` (staticOwnerOf, declaredOwnerOf, StaticOwner — the banner's "and what static functions on a type are declared on"); keeps 9. |
| `types/properties/value-walk.ts` (11) | FIXED by §1 (−heldType, −heldTypes) → 9. |
| `types/traits/struct-keys.ts` (11) | SPLIT: `namesMemberParameter` is no key rule (it judges `S in S`, a member parameter mistake, §8.1) → `types/fitting/member-arguments.ts` beside `isOneMember` (only user: constructs/declarations/declarations.ts) → 10. |
| `types/written/type-match.ts` (11) | FIXED by §1 (−labelOf) → 10. |

### 4. Cleanup found in passing

- **Dead surface entry:** depcruise `checkerSurface` lists `types/identity/recursive-types.ts`; nothing outside the checker imports it.
- **Not a surface:** `surface/reach.ts` sits in surface/ but no later phase imports it and `checkerSurface` doesn't list it (§1 moves it).
- **DRY, one meaning two homes:** a placeholder is `Variable.origin.of !== 'parameter'`; `isPlaceholder` and `mentionsOnlyPlaceholders` (inference/variables.ts) each spell that test, the latter on keys. Define it once on the key (`isPlaceholderKey`) and build both on it; the Variable doc in `type/index.ts` already names `rules/placeholders.ts` as where they're made.
- **DRY:** `rules/lifetimes/input.ts#InputPair` = `Pick<Requirement, 'holder' | 'value'>` of `summary.ts`.
- **Misfiled concern:** `traits/struct-keys.ts#namesMemberParameter` (§3).
- **Over 400 lines (wc -l; check how the AGENTS cap is measured):** `types/type/index.ts` 493, `types/inference/infer.ts` 491, `resolution/conformance/conformance.ts` 476, `resolution/choosing/named-functions.ts` 475, `resolution/type-matches/type-matches.ts` 464, `types/inference/system-reading.ts` 439 (fixed by §3), `types/inference/bounds.ts` 430, `types/written/resolve-type.ts` 418, `types/inference/system/index.ts` 404, `rules/lifetimes/reach-state.ts` 404.
- **Type-only cycles in scope** (`tsm cycles`; no runtime cycles): `type/{alias-uses,computed-types,index,struct-constraint-model}`, `lifetimes/{node-numbering,node-relation,reach-state}`, and inside inference `matching.ts ↔ infer.ts`, `variables.ts ↔ settle.ts`, `settle.ts ↔ aggregate-agreement.ts`.
- **Banner wording to fix on move:** union-members.ts says the algebra's `unionOf` uses it (it reaches it only through identity.ts); trait-calls.ts says lookup/members.ts reads through it (only via choosing/member-meaning); value-walk.ts lists must-use among its folds (moves out).

### 5. Proposed tsm.json entries (this scope)

```jsonc
{
  "cohesion": {
    "contract": [
      "src/compiler/checker/surface/**",          // models later phases read (checker-a owns the reasoning)
      "src/compiler/checker/contexts/**",         // contexts every check runs in (checker-a)
      "src/compiler/checker/types/type/**",       // the representation layer: the Type union, constructors, the seam's vocabularies
      "src/compiler/checker/types/algebra/index.ts",      // the algebra's constructors (checkerSurface)
      "src/compiler/checker/types/algebra/questions.ts",  // the algebra's questions
      "src/compiler/checker/types/text/type-text.ts"      // how every phase prints a type
      // syntax/**, src/foundation/**, binder/entities.ts: compiler brief
    ],
    // D1 (a): requested `module`; fallback (b): append to "contract"
    "module": [
      "src/compiler/checker/resolution/applying/call-kinds.ts",
      "src/compiler/checker/resolution/applying/silent-choice.ts",
      "src/compiler/checker/resolution/calls/places.ts",
      "src/compiler/checker/resolution/choosing/binding/binding.ts",
      "src/compiler/checker/resolution/choosing/candidates/witnesses.ts",
      "src/compiler/checker/resolution/conformance/parameter-bounds.ts",
      "src/compiler/checker/resolution/conformance/union-traits.ts",
      "src/compiler/checker/resolution/conformance/witnesses/declared-witness.ts",
      "src/compiler/checker/resolution/conformance/witnesses/default-witness.ts",
      "src/compiler/checker/types/fitting/fit/index.ts",
      "src/compiler/checker/types/fitting/join.ts",
      "src/compiler/checker/types/fitting/member-arguments.ts",
      "src/compiler/checker/types/inference/settling/settle.ts",
      "src/compiler/checker/types/inference/variable-bounds.ts",
      "src/compiler/checker/types/inference/variables.ts",
      "src/compiler/checker/types/parts/literal-types.ts",
      "src/compiler/checker/types/properties/handles.ts",
      "src/compiler/checker/types/properties/value-kinds.ts",
      "src/compiler/checker/types/properties/value-walk.ts",
      "src/compiler/checker/types/traits/constraints/required-members.ts",
      "src/compiler/checker/types/traits/derived/data-kind.ts",
      "src/compiler/checker/types/traits/derived/sendability.ts",
      "src/compiler/checker/rules/flow/solve.ts",
      "src/compiler/checker/rules/lifetimes/summaries/composition.ts"
    ],
    "max-entries-for": [
      "src/compiler/checker/types=12",   // one sub-folder per depcruise layer
      "src/compiler/checker/rules=14"    // one sub-folder per rule family; lower if checker-a moves loose files out
    ]
    // D2 (a): requested `max-exports-for`, paths after §2/§3:
    // types/type/index.ts=45, types/type/answers.ts=20, types/type/computed/index.ts=19,
    // types/type/primitives/index.ts=11, types/inference/variable-bounds.ts=15,
    // types/algebra/index.ts=14, types/written/patterns/pattern-types.ts=14,
    // resolution/choosing/binding/binding.ts=13, resolution/conformance/witnesses/witness-outcomes.ts=13,
    // rules/lifetimes/summaries/summary.ts=13, types/fitting/fit/index.ts=13
  }
}
```

Paths assume §2's groupings; drop the folder segment for any grouping not taken.

### 6. Risks

- **depcruise:** every move stays inside the checker's layer order (each target layer ≥ every import of the moved code, ≤ every user). Path lists to edit in the same commit: `checkerSurface` (`resolution/choosing/binding.ts`, `types/type/{primitives,function-types,computed-types,well-known,field-projections,field-order,mark-orders}.ts`, `types/written/{named-types,pattern-types,any-grouping}.ts`, `types/fitting/fit/index.ts` unchanged; remove `types/identity/recursive-types.ts`). `typeModelLayers` only if `variance/` merges into `properties/`.
- **Cycles:** none of the §1 moves adds a runtime import cycle (checked per row). The §2 groupings must keep sibling sub-folders one-directional; run `tsm cycles --runtime` and `tsm imports` per folder after each batch.
- **400-line cap after merges:** `type-matches.ts` (464 already) gains `labelOf`; `system/fixing.ts` ≈220 and `algebra/questions.ts` ≈207 after merges are fine; `tie-breaking.ts` ≈167.
- **Fixpoints to carry in the same batch:** relate → equal, through-parts; binding → bounds, notes; recursive-types gateway (recursion.ts) moves with it; reach.ts → heldTypes.
- **Stale docs/reuse lines** (mentions found): primitives (12), type-parts (8), traits/constraints (5), paired-parts (3), struct-keys (3), function-types (2), value-walk (2), surface/reach (2), fit/reshaping (2), choosing/binding (2), and one each for union-members, recursive-types, known-requirements, common-entry-rules, inference/equal, through-parts, inference/bounds, fitting/numeric, trait-calls, call-arguments, function-kinds. `tsm move` rewrites path mentions; symbol moves need `tsm mentions --moved`.
- **Overlap with other scopes:** checker-a decides `surface/**` and `contexts/**` as contracts, wiring roots, and `getters.ts`/`testing.ts`/`open-agreement.ts` (rules/ count). `types/type/**` as a contract also clears `packRestSlot` and other type-model hits in checker-a's homes.
