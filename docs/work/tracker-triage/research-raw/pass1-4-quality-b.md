---
description: pass-1 triage of tracker rows Q98–Q162 (Code quality, lines 185–222) against main at cfe38cc37
owner: tech-lead
status: active
applies_to: docs/work/tracker.md
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [tracker, triage, research]
---

# Pass 1 — Code quality b (Q98–Q162)

Repros ran in `/tmp/q4b` (a package made by `ista init`) with `dist/cli/main.js check`.

| id | bucket | importance | loc | confidence | evidence | fix or reason |
|---|---|---|---|---|---|---|
| Q98 | MEDIUM | mid | -10 | mid | `program-type-rules.ts:148` still answers `variances.running(declaration)` → all `invariant`; `emptiness/emptiness.ts:183` `traitsDecide` still skips constraints. `fittingInstantiations` in `resolution/conformance/met-instantiations/index.ts` | Read a trait's variance in the instantiation search only once an instantiation is a candidate; drop the `running()` probe and the `traitsDecide` dodge |
| Q108 | MEDIUM | low | +40 | mid | No such check exists. A rough grep finds 106 exported names declared in more than one `src` module, so the allow-list needs triage first | Add a tsm/test sweep for duplicated exported names, triage the 106 hits into renames or an allow-list |
| Q111 | MEDIUM | mid | ±0 | high | `ConversionRules.exact`/`entersAny` still return boolean (`fit/index.ts:129,149`); `MatchNotes.#waits` counter (`inference/system/bounding/notes.ts`); applicability diffs `inference.waits` (`binding/applicability.ts:248-261`); `let conversion` at `fit/conversion.ts:88` | Thread `Answer` through fitting; remove the waits counter and the captured `let conversion` |
| Q112 | STALE | low | 0 | mid | Superseded by type-consumers D1 (`done/type-consumers/plan.md:111`): `only(1)` for `x: T & Int` now infers `T = Int`. Repro with and without a `String` overload: no diagnostics | The scenario no longer reaches 5100 or 5002 |
| Q114 | EASY | mid | 0 (tests) | high | Still `fc.constantFrom(...)` with `numRuns: 40/300`: `grammar/index.test.ts:152,161`, `checker/cut-names.test.ts:90`; `member.test.ts:253` is pinned to one seed | Loop over every site with named exclusions instead of sampling (test-only) |
| Q115 | EASY | low | +5 | mid | `relate.ts:253` `throughOne`: several candidates still give `pendingAnswer` when a found meet's parts relate (`:342`). The row says it can't be reached from the surface | For a found meet, relate every relating part (conjunctive) instead of answering not yet |
| Q116 | EASY | low | +20 | mid | No enforcement. Direct reads remain only at the design sites: `type-matches.ts:320,358`, `type-match-patterns.ts:120`, `emptiness.ts:196`; `answers.ts` already exports `mayHold`, `isPending` | Add named readers for those 3 sites in `answers.ts`, then a grep test, or make `Answer` opaque |
| Q117 | EASY | low | -10 | mid | `choice.ts:322` `membersRequirementOf(candidate) === undefined` in `preferred`, and `meetRequirementAmong` (`:336,351`) brings it back after ranking | Fold the meet exception into the rank |
| Q119 | STALE | low | 0 | mid | The timing criterion belonged to the type-consumers merge QA (`done/type-consumers/merge-qa.md` "golden timing"). No live doc, agent definition or script holds a merge timing criterion now (`scripts/profile/check-workloads.ts` is ad hoc) | Its process is archived. If a perf gate comes back, file it new |
| Q121 | MEDIUM | low | ±0 | high | Fixed in part: `fit/index.ts` is 349 lines; `expressions/calls.ts` and `contexts/body-context.ts` are gone (split). Still over 400: `inference/infer.ts` 497, `patterns/walk/index.ts` 422, `inference/system/bounding/bounds.ts` 442. About 25 other prod files are 400–514 lines (`types/type/index.ts` 514, `named-functions.ts` 492, `type-matches.ts` 483, …). `tsm cohesion` checks 500 LOC, not AGENTS.md's 400 lines | Rewrite the row as the current list, or align the AGENTS.md limit with the cohesion gate; split the rest |
| Q122 | MEDIUM | low | -15 | high | `types/traits/fields/field-types.ts:149` `storedFieldOf` and `:174` `fieldTypeOf` both meet the parts' rows; `field-reads.ts:51,180` | One owner for combining a meet's field types |
| Q124 | EASY | low | -15 | mid | `constructs/declarations/layout/index.ts:156` `fieldNamed` sorts and memoizes; `:174` `writtenFieldGroups(declaration)[0]`; `:306`; `rules/boundary/json-forms.ts:164` | One name-to-position lookup reusing the shape's name order |
| Q125 | EASY | mid | +5 | low | `well-known.ts:24` `wellKnownArguments` matches only `nominal`. `resultPartsOf` (`:41`) calls `unfolded(type)` itself; the other ~13 callers don't. Repro: `type Nest = Array<Nest \| Int>` iterated with `for` checks clean | Move `unfolded` into `wellKnownArguments` (one home), then spot-check Future/Resolver at runtime |
| Q126 | MEDIUM | low | -20 | mid | `binder/link/top-level/rules.ts:21` still builds `{kind:'primitive'}` entities; `PrimitiveEntity` in `binder/entities/index.ts:31`; readers switch on it (`lookup/denotations/named.ts:85`, `lowering/calls/emit-call.ts:109`, `lowering/tables/constants.ts:41`) | Bind primitives to the prelude's extern struct entity always, with a prelude-less fallback in one place |
| Q127 | MEDIUM | low | +10 | mid | `rules/lifetimes/summaries/summary.ts:70,92,144,157` and `composition.ts:85,149` list `reassigns` (and the other fields) by hand in each operation | A field table that each operation goes through exhaustively (`satisfies Record<keyof Summary, …>`) |
| Q128 | EASY | low | -10 | high | `analysis/state/value-change.ts:83` `recordReassignment` and `:118` `cellMayChange` each decide which input to record in `analysis.reassigns` | One `reassignedInput(analysis, node)` helper used by both |
| Q129 | MEDIUM | low | ±0 | low | `constructs/expressions/literals/literal-types.ts` `retainedInitializer` still walks `holdersOf` to the parent `VariableDeclaration` | Investigation (keep singleton at source, widen at use): a design choice |
| Q130 | EASY | low | -10 | low | Origin checks scattered: `inference/variables.ts:77`, `shape-expectations.ts:14`, `settling/aggregate-agreement.ts:78,95,98`, `algebra/keys.ts:72`, `text/type-text.ts:392` | Named classifiers beside `VariableType`'s origin union |
| Q131 | MEDIUM | low | ±0 | low | `rules/annotations/index.ts:345` resolves through `checker.constantNamed`. Not reproduced: needs an incremental-invalidation test | Make annotation-type lookup not depend on the constant's evaluation; check with an editor-revision test |
| Q132 | EASY | low | -20 | high | Partly done: `signatures/call-at.ts:102` `writtenParameter` asks `parameterOfWrittenArgument` when a binding exists, but keeps its hand-written named/self/rest fallback (`:108-123`) | Always bind with `bindWrittenSoFar` and delete the fallback |
| Q133 | EASY | mid | +10 | high | Repro: tuple type `(\n  Int.\n  Array<Int>,\n)` gives 5020 "'Array' takes 0 type arguments" and 5132, with no parse error | Type-name parsing doesn't continue a qualified name across a line break |
| Q134 | STALE | low | 0 | high | Fixed by 9ae3f673b/3b09c9883 (2026-11-30, pinned `it.each` cases). A temporary copy of the test pinned at `const validOrder: Order =` (form-schema) and at identity.ista's `const v` (Q89's site) passes | Fixed; Q89 is the same and also fixed |
| Q140 | EASY | low | -10 | high | `binding/applicability.ts:56,95,106` `endsInTrailing` flag; `applied-call.ts:111`; `declarations/functions/clashes.ts:185` | Pass the trailing lambda as its own input through choosing |
| Q141 | EASY | low | -5 | high | `constructs/desugaring/unwrap.ts:33-35` `checked` re-runs `besidePossibleNone(context.typeOf(operand))` beside `optionalOperand` (`access/optionals.ts:118`) | `!` reads the core `??`'s recorded decision |
| Q143 | MEDIUM | mid | ±0 | high | File moved to `constructs/narrowing/changes.ts`; its banner still says a call in a nested function changes the path whole | First measure how often it bites, then decide on resolving earlier |
| Q144 | MEDIUM | mid | +30 | high | Repro: `if b is Box{v is None}: … else: b.v + 1` → 5016 `Int?` | Teach the failed part's difference when the root's type surely has the shape |
| Q145 | MEDIUM | mid | +50 | high | Repro: `A \| B` with `if d is One: return` then `if d is B: return` then `d.by` → 5013. Swapped order: no error | Track variants per enum member (`constructs/narrowing/variants.ts`) |
| Q146 | MEDIUM | mid | +30 | high | Repro: `const x: Float? = 3` then `x + 1.0` → 5016; `const y: Int? = if c: 5 else: 6` then `y + 1` → 5016 | Narrow by the converted value and by the branches |
| Q147 | MEDIUM | mid | +40 | high | `types/type/index.ts:144` `nominalType` accepts any arity; `wellKnownType` templates are argumentless nominals | A separate template type; `nominalType` asserts arity |
| Q148 | MEDIUM | low | ±0 | mid | `checkChangedPlace` (`resolution/calls/places.ts:68`) only at `assignments.ts:306` and `call-arguments.ts:74`; narrowing is told separately via `passedViews`, `readReceiver`, `checkDrop` | A seam hook that fires where the change takes effect |
| Q149 | MEDIUM | mid | +30 | high | Repro: after `if b.cache == none: return 0`, `match b: case Bag{cache is None}: "x"+1` reports 5001 in the case and no 5422; `case Bag{cache is Int}` alone reports 5400 | Exhaustiveness and reachability read the subject's part facts (P19 Rule 4) |
| Q153 | EASY | mid | -5 | high | Repro: `g()?..5` → 2001 "Expected a member name"; `formatter/expressions/index.ts:384` ad hoc `?` + `..` spacing | Scanner: no `?.` before `.`; drop the formatter case |
| Q154 | EASY | low | ±0 | high | `foundation/text/span.ts:21` and `syntax/tree/span-order.ts:30` both still define `encloses` (fields differ: start/end vs from/to) | Express the anchored one through the plain one, or close the row as not worth it |
| Q155 | MEDIUM | low | +10 | high | `runtime/run/holders/lifetimes.ts:212-217` `owned` still forgets 4 caches by hand | A registry of value-keyed caches that `owned` notifies |
| Q156 | EASY | low | +10 | mid | Rules dropped in f4ddb29f0; `.dependency-cruiser.mjs` has no runtime-held-state rules | A decision task: re-add 1–2 rules over today's files, or close |
| Q157 | EASY | low | 0 | high | Stale names still present: 2 hits in `docs/arch/diagrams/toolchain/runtime-map.architecture.json`, 3 in `toolchain.archify.md` | Redraw the diagrams (docs only) |
| Q159 | EASY | mid | 0 | high | `localeCompare` still at `definition/validation/ownership.ts:42`, `checker/rules/lifetimes/groups.ts:47`, `checker/wiring/program/program-inputs.ts:65` | Switch to `compareOrdered` |
| Q162 | EASY | low | +6 | high | The row's path is wrong: `memo/entries/index.ts` `#produce` already has catch/finally. The unsafe one is `foundation/structures/memo/revision-memo.ts` `get` (`#open`, `#placeOf`, `#reached` pushed with no try/finally) | Wrap `compute()` in try/finally that restores the three stacks; fix the row's path |

Counts: STALE 3, EASY 18, MEDIUM 17, GROWS 0.

## Notes

- **Q134 and Q89 (outside this slice)** are one bug, fixed by 9ae3f673b/3b09c9883. Both sites pass. Q114 (random sampling) is why they surfaced at random; fixing Q114 keeps them caught.
- **Q114 duplicates the root cause** behind B165/B167/B169/Q89/Q133. Q133 also surfaces only through `cut-names.test.ts`'s sampling.
- **Narrowing rows that share one area** (`constructs/narrowing/`; the rows cite the old `rules/narrowing/`): Q143, Q144, Q145, Q146, Q148, Q149. Q144 and Q149 both concern part facts (learning them, then letting `match` use them), so they could be fixed together. Q148 is the seam that Q143's change sites would also feed.
- **Answer/fitting cluster:** Q111, Q115 and Q116 all concern how "not yet" travels through fitting and relating. Q111 is the core; Q116's enforcement is cheapest after it.
- **Choosing cluster:** Q117 and Q140 both touch `resolution/choosing` ranking and inputs. Q132 depends on the binder's partial binding being total enough for the editor.
- **One-home rows that are small and mechanical** (good for a quick batch): Q124, Q128, Q130, Q141, Q154, Q159, Q162.
- **Q121's premise has drifted:** AGENTS.md says 400 lines, while the enforced gate (`tsm cohesion`) counts 500 LOC without comments. Either the doc or the gate should change before the rows are split.
- **Q125:** centralizing `unfolded` inside `wellKnownArguments` is probably the whole fix. `resultPartsOf` already does it locally.
- Q133 also exposes a misleading message ("'Array' takes 0 type arguments") worth noting when it's fixed.
