---
description: research for proposal 25B's plan — what the checker's lifetimes analysis (`checker/rules/lifetimes`, its `Summary`) and lowering's held-read predicate are today, which of 25B's claims about them hold, how relevance to disposables is baked in, measured cost of widening, and a suggested split of the widening into phases with owned files and the contract to specify; read before planning or implementing 25B stage 2's summary widening or the shared held-read predicate
status: active
last_updated: 2026-12-12
tags: [visible-copies, proposal-25b, lifetimes, summary, held-reads, research]
probed_commit: 2721e5e7e
---

# 25B research: the lifetimes `Summary` and the held-read predicate

## Brief

Research scout for planning proposal 25B. Read-only on code; you write exactly one file.

Repo worktree: /Users/arash/Projects/istalang/.work/visible-copies (commit 2721e5e7e). Read docs/proposals/25b-visible-copies.md fully first (focus: the model, rules 2, 5, 6, Implementation notes Stage 2/3). Read AGENTS.md, src/compiler/AGENTS.md, docs/reuse/types-and-fitting.md, and relevant parts of docs/arch/architecture.md (outline with `rg -n '^#+ '`, read only relevant sections).

WHY: I'm the tech-lead writing the implementation plan. 25B reuses the checker's lifetimes analysis `Summary` (src/compiler/checker/rules/lifetimes/summaries/summary.ts) as its one fact model: widened from "values reaching a disposable" to every heap value, gaining an *opens* item, typed ambient writes, *moved from P* relations ending at let-go, four named relations (*contains*, *may share*, *reaches* = type-reach.ts, *may alias*) as one module, lambda-summary substitution at each call along `calls`, witness substitution through conversions, mocks' fit check, whole-program bottom-up least fixpoint, and one "held-read" flow predicate shared by lowering and checker. I must decide whether this widening is a structural refactor phase of its own (before any behaviour), how big it is, what parts can run in parallel, and the contract (types/signatures) other phases code against. Findings that would change the plan: proposal claims about the existing Summary that are false (does it already cover inputs: captures, cells, closure itself, globals, handle-watched values, invoked function results? does it have effects, gives, reassigns, calls, access, unseen, conversions? is it bottom-up over the whole program with a fixpoint? does `emptySummary` / `nativeSummary` exist?), how relevance-to-disposables is baked in (one filter or smeared), performance characteristics (how many functions get summaries today; what would happen if nearly all become non-empty), duplication or quality debt, and where `flow-ir.ts` and any held-read predicate live and who uses them.

Investigate, with file paths and symbols:
1. The full lifetimes rule folder: summaries/ (summary.ts, summary-items.ts, composition.ts, dispatch.ts, escaping.ts, producer.ts, declaration-summaries.ts), analysis/, findings/, type-facts/ (type-reach.ts), lifetimes.ts, declared.ts, facts.ts, groups.ts, input.ts. What each does in 1–2 lines; the Summary type verbatim.
2. How summaries of lambdas passed to higher-order functions are handled today (substitution?), witnesses/conversions, natives (@Keeps, nativeSummary), mocks.
3. Where the disposable-relevance filter lives; what widening to every heap value means concretely.
4. `src/compiler/checker/surface/flow/flow-ir.ts`: what it is, its consumers; any held-read predicate; does lowering consume checker flow facts today?
5. Existing tests for the analysis and their style.
6. Rough size of widening, natural sub-parts with owned files, parallelizable parts, and the contract to specify.

Report evidence (paths, symbols, short quotes, explicit "not found"), plus judgment where asked. Write the FULL report to /Users/arash/Projects/istalang/.work/visible-copies/docs/work/visible-copies/research-raw/summary-analysis.md with front-matter (description: what it covers and when to read it; status: active; last_updated: 2026-12-12; tags; probed_commit: 2721e5e7e), a "## Brief" section with this brief verbatim, then "## Report". Return to me a digest of at most 50 lines: key facts, false proposal assumptions, risks, suggested split with sizes.

## Report

`L/` = `src/compiler/checker/rules/lifetimes/`. Design: `docs/work/done/static-lifetimes/design.md` (§5 analysis, §5.3 summaries, §5.4 calls decided later, §5.5 unseen code, §5.7 paths); accepted over-rejections in `findings.md`.

### 0. Headline findings
1. Domain is handle reach, not value nodes: `a ⇝ b` = "some handle reachable through what `a` holds is one `b` holds directly"; alias = hold one handle directly; share = reach one handle (`L/analysis/state/reach-state.ts` banner). Every pair is filtered over handles (`L/analysis/state/entry-state.ts allowedBy` → `ReachPairs.allows(mayReach|mayAlias|mayShare)` over `HandleReach`). Two `Array<Int>` values can never relate even with relevance dropped: widening is a domain change, not a filter removal.
2. Relevance is smeared: `Nodes.isRelevant` gates 25 sites in 13 files, plus 8 type-level places, plus the implicit handle-only pair filter (§3).
3. Callback substitution covers effects only: `calledBack` (`L/analysis/calls/calls.ts`) applies a closure-made-here's effects/leaks/unseen, each closure parameter bound to every node the call was given. Results only via `withProducer` (nullary function parameter; sync, non-recursive callee, no `&` params, non-relevant result, a `share` requirement).
4. Witnesses are not substituted per instantiation: generic requirement calls are unseen (`operations.ts` `call` → `unknownCall`), witnesses checked by types (`checkWitnesses`). The symbolic form was built and reverted (design.md §5.4, commit `45610cbf`). 25B's `n->edges.sort()` verdict and rule 7's lend on it depend on this.
5. Mocks: no handling in `L/`; `rules/testing.ts` checks target typing only.
6. Held-read predicate only in lowering (`src/compiler/lowering/flow/reads/held-reads.ts` `heldReads`, `readFactsOf`), fact-free, one consumer (`lowering/flow/writer.ts:146`).
7. Measured: simulated widening (handle pair filter still on) takes lifetimes on FormBuilder+std from 571 ms to 1852 ms (3.2×); tracked values 2,391 → 8,390–10,418.

### 1. The folder (6,771 non-test lines, 2,343 test lines)
- `lifetimes.ts` (391): `Lifetimes`; entry tables (callees, groups, analyses, summaries, default results, reports, transients); SCC groups from `doesNothing` until `sameGroupAnalyses` (`groupRoundLimit` 1000); callers read callee summaries only; natives/`@Keeps`/fields functions by declaration (`#bodilessSummary`); public `check(module)` and `reachesDisposable` only.
- `facts.ts`: `typeFactsOf` (per-type entries relevanceOf, reachOf/knownReachOf, cellOf, keyOf, one ReachPairs). `input.ts`: `Input`, keys. `groups.ts`: `groupOf`, `hasCode`, `doesNothing`, `sameGroupAnalyses`. `declared.ts`: defaults (functions of params before them, `withDefaults`), constant initializers (roots), `dispose`.
- summaries/: `summary.ts` (Summary, GivenValue, emptySummary, summaryOf canonical form, sameSummary, withoutCoveredShares); `summary-items.ts` (Effect, ResultRelation, Requirement, TypedCycle, Conversion, keys); `composition.ts` (instantiated, boundBy, joinedSummaries, composedEffects); `dispatch.ts` (witnessesOf, conversionsOf, witnessesPutIn, witnessesConvertedIn); `escaping.ts` (typesBreak, escapingCycles, cycleRelevance); `producer.ts` (CallSummary, withProducer); `declaration-summaries.ts` (nativeSummary, constructorSummary).
- analysis/: `index.ts` (analyze: holdsNothingRelevant → one pass, else fixpoint + recording pass; lazilySeparated may run twice; nested lambdas analysed once, callers unseen); `body.ts` (BodyAnalysis, AnalysisContext); `operations.ts` (per-op transfer table; `iterate` special case readsWhatItIterates/cursorOver); `calls/calls.ts` (applySummary, calledBack, unknownCall, putIntoAny, checkEscapingCalls); `calls/direct-call.ts` (producer replay); `calls/dispatched.ts` (union trait call = joined witnesses); `calls/given.ts` (results, gives, defaults, watched); `calls/invocation.ts` (suppliesInvocation, observesSharedState); `captures.ts`; `inputs.ts`; `summarize.ts` (the one projection); state/ (reach-state bit rows, nodes with isRelevant and lastUsesOf, flow-state KnownFunction = closure|parameter|items, bindings, paths, places, value-change, entry-state allowedBy); cycles/ (cycles, reach-pairs); unseen/ (runUnseen, lazy separation).
- findings/: finding.ts, reports.ts. type-facts/: type-reach.ts (HandleReach {top, inner, topClosures, innerClosures}, handleReachOf, mayReach, mayAlias, mayShare), externs.ts (@Holds, @Keeps, summarizedByDeclaration), transients.ts.

Types verbatim:

```
Summary { effects: Effect[]; result: GivenValue; gives: GivenValue; requirements: Requirement[]; always: TypedCycle[]; callReach: Input[]; leaks: Input[]; unseen: boolean; observesHeap: boolean; calls: Input[]; reassigns: Input[]; access: Input[]; conversions: Conversion[] }
GivenValue { relations: ResultRelation[]; reachesItself: boolean }
CallSummary extends Summary { producer?: { result: InvocationResult; summary: Summary } }
Effect { from: Input; to: Input; inside: boolean }
ResultRelation { input: Input; relation: 'reaches' | 'reachedBy' | 'aliases' | 'shares' }
Requirement { kind: 'reach'|'share'; origin: 'write'|'separation'; holder: Input; value: Input; holderType: Type; valueType: Type|undefined; lands: 'place'|'behind' }
TypedCycle { holder: Type; through: Type[]; sources: Type[]; kind; deciding: Type }
Conversion { to: AnyType; member: Type }
Input = {kind:'parameter'|'capture'|'cell'; index} | {kind:'self'} | {kind:'watched'} | {kind:'global'; entity; type} | InvocationResult {kind:'invocation'; parameter; type} | InputPath {kind:'path'; of; part; key; type}
```

AnalysisContext: facts, calleeSummary, parametersOf, substitute, readsWhatItIterates, witnessesOf, conversionsOf, witnessesPutIn, defaultResult, transients.

### 2. Claims vs code
- Inputs (params, captures, cells, self, globals, watched, parts): true; transients only when relevant.
- Invocation results: partial (nullary, producer-only, no argument binding).
- effects/result/gives/reassigns/calls/access/unseen/conversions: true. emptySummary/nativeSummary: true.
- opens, moved-from-P, host-extern fixed summary, mock fit: not found.
- Typed ambient writes: partial (globals/paths typed; no classification of call-result handles).
- Result relations: map roughly (none = fresh; reaches ≈ fresh top with input parts; reachedBy = part of input; aliases = the input).
- *reaches* = type-reach.ts: not as-is (relevance-pruned: inert fn → no closures/handles; `T: Inert` → nothing).
- *may alias*/*may share*: new semantics; names collide with existing mayAlias/mayShare.
- Bottom-up fixpoint: true, but lazy per module via entries (design §5.3 "No whole-program pass exists").
- nativeSummary: handle result reaches args; value result aliases args (so slice aliases its receiver today); watched where applicable.
- Lambda substitution: effects only, coarse binding. Witness substitution: false (reverted once). Conversions lifted: true.
- Escaping function values checked at creation: precedent exists. "May reach a disposable = not Inert": already true.

### 3. Relevance sites
isRelevant: operations.ts ×6 (67, 80, 113, 159, 233, 308), captures.ts ×3, calls/invocation.ts ×3, index.ts ×2 (fast path), inputs.ts ×2, value-change.ts ×2, body.ts:230, summarize.ts:51, entry-state.ts:31, calls/given.ts:43, unseen/index.ts:44, calls/calls.ts:371. Type-level: body.ts relevance()/cycle recording, calls.ts:162, escaping.ts, declared.ts:132, cycles.ts:63, lifetimes.ts:333 and :101, transients.ts, type-reach.ts own/enters. Implicit: allowedBy/ReachPairs over HandleReach.
Widening = split tracked vs reported-as-cycle; admit value-node pairs; de-relevance type-reach for copies; tracking policy may be "contains unbounded node / handle / type param / any / closure" (saves ~20% on FormBuilder).

### 4. flow-ir and held reads
flow-ir.ts: CFG of value ops built from CheckedBody; consumers: checker rules/flow(+build), rules/lifetimes (~18 files), rules/disposal, surface/body, wiring/body/facts; lowering context, flow/{operations,variables,layout,exits}, field-loops, places, reads, waits.
held-reads.ts: heldReads(flow, ReadFacts{reachable}), readFactsOf(writer) (captures, transients, closure parts, & params by register type, places lent to future calls); fact-free changes/writes/runsCode; uses usesOf. Movable beside flow-ir (imports already checker-side); readFactsOf must derive from flow + signature (`referenceParameters`). Lowering never reads lifetimes summaries.
Duplication: lastUsesOf vs usesOf; runsCode/writes vs observesSharedState; readFactsOf.reachable vs cells/escaped. Doc drift: definition.md:121 "but a native given values alone" vs code (every call runs code).

### 5. Performance (probes over std and examples/FormBuilder)
std: 457 flows, 262 relevant, 322 copy-relevant, 403 non-primitive; values 7,001 / relevant 1,895 / copy-relevant 2,401 / non-primitive 3,151; lifetimes 333 ms → simulated 351 ms.
FormBuilder+std: 1,211 flows, 388 relevant, 838 copy-relevant, 1,031 non-primitive; values 17,467 / 2,391 / 8,390 / 10,418; bodies ~2.0 s; lifetimes 571 ms → simulated 1,852 ms (lower bound; real value-node pairs are denser; more separations mean more double runs; the fast path disappears; edit cutoffs weaken).

### 6. Tests
~110: lifetimes.test.ts 27 (snippets → findingsIn `line:kind`), witnesses 15, producer-call 11, externs 11, separation 10, commute 6, value-changes 6, edits 5 (incremental cutoff), closure-captures 4, behind-parts 3, conversion-witnesses 2, summary.test 2 (fast-check canonical form), reach-state 2, node-relation 1, groups 1; test/lifetimes-soups.sweep.test.ts 4 (fast-check soups, accepted programs pass the ownership verifier and run; cyclic-programs rejected). No golden std summaries.

### 7. Debt
Summary fields hand-enumerated in 5 places; withProducer is a special case to absorb; iterate special case; mayAlias/mayShare naming; relevance smeared.

### 8. Split (sizes, deps)
W0a field table (S; summary.ts, composition.ts, producer.ts). W0b tracking seam (M; analysis/**, facts.ts, transients.ts, lifetimes.ts). W0c held reads to checker/surface/flow + mayChange seam + lastUses merge + doc fix (M). W0d relations module + renames (M; needs @UnboundedSize or an isUnbounded seam). W0a–d parallel and behaviour-neutral. W1 domain widening + golden std summaries (L; after W0a/b/d). W2 new items (L). W3 callback substitution, delete withProducer (L, high risk). W4 witness substitution (L, highest risk). Stage 3: mocks, leaving function values, checker held reads with facts (M).

Contract sketch: contains(T,U), mayShare(T,U), reaches(T): HandleReach, mayAlias(H,K); ResultRelation + {relation:'movedFrom'} variant; Opening{input,type}; typed Write{input,type,ambient}; invocation inputs with argument relations; Lifetimes.summaryAt(call): CallSummary, tracked(type); ReadFacts{reachable, mayChange}; heldReads(flow, facts).

Spec simplifications: narrower tracking policy; std claim on sort instead of W4 for n->edges.sort().
