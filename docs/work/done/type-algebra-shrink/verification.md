---
description: Measured baseline, reproducible behavioural probes and phase-specific parity checks. Read before changing an algebra or fitting contract.
owner: compiler
status: active
applies_to: checker, lowering, tests
last_verified: 2026-11-23
last_updated: 2026-11-23
tags: [type-algebra, verification, baseline]
---

# Review baseline and parity checks

## What was measured

Reviewed `72851af7..ce74b76a` on `type-algebra`. Proposal 21’s completed work is in `docs/work/done/type-algebra/`. The subsequent `docs/work/done/type-consumers/` changes are already in the baseline. In particular, budget-aware answers, value guarantees, field queries and the concrete lowering seam already exist. The shrink should reuse them. The architecture decision “Type consumers ask the engine one question per operation” describes the intended boundary. The raw readers, escape hatches and partial enforcement in [the inventory](consumers.md) qualify how closely the current implementation follows it.

Counts are newline-terminated physical lines of tracked `src/**/*.ts`, excluding `*.test.ts`, `*.test-kit.ts` and `*.sweep.ts`. Counts include import statements, comments and blanks. Directories overlap.

| Scope | Base files / lines | Reviewed files / lines | Net lines |
|---|---:|---:|---:|
| All production TypeScript under src | 849 / 122,114 | 911 / 132,420 | +10,306 |
| Checker types | 83 / 14,597 | 122 / 19,985 | +5,388 |
| Checker algebra | 0 / 0 | 14 / 2,202 | +2,202 |
| Checker resolution | 45 / 8,733 | 50 / 9,852 | +1,119 |
| Checker constructs/patterns | 22 / 3,483 | 26 / 4,340 | +857 |
| Checker wiring | 20 / 3,498 | 26 / 4,351 | +853 |
| Compiler lowering | 69 / 11,493 | 71 / 12,194 | +701 |

The entire historical diff spans 774 files and includes other work, tests, documentation and moves. Attributing its whole line delta to algebra would inflate the opportunity. For each implementation phase, run the following against its actual parent, then against `ce74b76a` after integration.

```sh
git diff --numstat --no-renames "$base" "$head" -- \
  ':(glob)src/**/*.ts' \
  ':(exclude,glob)src/**/*.test.ts' \
  ':(exclude,glob)src/**/*.test-kit.ts' \
  ':(exclude,glob)src/**/*.sweep.ts' |
  awk '{ added += $1; removed += $2 } END { print added, removed, added-removed }'
```

Show additions, deletions and net together. Record tests/documentation separately. Count moves across production boundaries explicitly. Preserving equivalent code by moving it into an excluded file or packing several operations on one line earns zero credit.

## Observations from the reviewed build

**Primitive clause equivalence.** Compared the production `basicEmpty` and `basicSample` for each nonempty positive subset of seven atoms, `Int, -9, -1, 0, 1, 2, 14`, and every negative subset of the same atoms. An independent membership check tested whether a candidate satisfied every positive and no negative. The ordered sample candidates were `0, 1, 2, 3, 14, -1, -9`. That contains the first available nonnegative integer for every cofinite case in this corpus and every possible positive singleton. All **16,256** clauses agreed on emptiness and the exact literal or absence of a witness. The reasoning generalizes because a clause can require at most one distinct literal or exclude finitely many values of an entire base. The finite experiment by itself establishes parity only for the listed atoms.

**Rules-object identity.** `types/algebra/questions.ts:algebraTables` registers an entries table in a WeakMap keyed by the exact rules object. `wiring/program/program-type-rules.ts` registers `typeRules`, then spreads it into `fitting`. `budgetHolding` and matching views can spread again. With a counting table factory, `isEmpty(Int, rules)` consulted the table once, while the same question on a spread copy and on its budget-holding view consulted it zero times. All three returned “no”. Separately, using `universe.test-kit.ts` and a real checker, compared `isBelow`, `areDisjoint` and `equivalent` on all 90 × 90 ordered type pairs across the checker’s registered rules, fitting rules and a spread rules object. All **24,300** questions returned the same interned answer across views. These experiments establish a path difference. They leave cross-revision dependency observation and recursive entry stand-ins open. A redesign must also exercise them before changing table participation. Compare `checker/revisions.test.ts` and the revision sweeps with cold vs reused program entries after editing a trait or bound. Record the observed dependency reads and which member receives the cyclic stand-in.

**A union specification conflict with a concrete result.** Section 4.2 says that a member merges into an `any` through trait variance. Section 8.3 says that a member meeting only through variance stays beside it. With the real universe checker, `unionOf([IntSource, any(Conv<Int?>)], rules)`, where `IntSource` meets `Conv<Int>`, produced kind `any` and text `any(Conv<Int?>)`. The name of a met-instantiations test suggests separation, but its assertion checks diagnostics and cannot distinguish one member from two. Preserve the branch’s present result with a shape assertion in any structural phase touching ranking or variance. The language owner can reconcile the text separately. There is also an existing variance-during-query issue Q98. [Union specification](../../../spec/04-types/02-unions.md) · [Trait-object specification](../../../spec/08-generics-and-traits/03-trait-objects.md)

**A reproducible union-order dependency in generic fitting.** These declarations type-check together on the reviewed branch.

```ista
fn test<A, B>(x: (A, Int) | (String, B)) -> Int: 0
fn call(x: (Bool, Int) | (String, Int)) -> Int: test(x)
```

Reversing just the parameter type of `call` to `(String, Int) | (Bool, Int)` gives diagnostic **5100**. The inference relation pairs multiple variable-containing members positionally. Equality searches for a unique pairing by shape, and type-match patterns probe candidates with bindings. Share only their fixed/open partition and exact-repeat operations. Preserve both observed outcomes during the shrink. Deciding whether order should affect this program is separate language work.

**Tests actually run.** In an isolated archive of `ce74b76a`, with Node 24.9.0 and Vitest 5.0.5, 154 tests in 12 files passed. The files were algebra’s `algebra`, `laws` and `spec-rules`, inference’s `not-yet` and `inference-laws`, `fitting-order`, `question-budget`, pattern `exhaustiveness` and `takes`, `met-instantiations`, `witness-closing` and `test/type-consumers.test.ts`. The same-workspace sibling installation supplied dependencies to the archive. This was a targeted baseline run. The full `npm run verify` gate applies to implementation commits.

## Checks for the original local candidates

Use the before version as a black box where a public result has multiple valid representations. Compare diagnostic codes, severity, message, order, related spans and selected witnesses. For lowering compare stable Definition serialization and execution of the same fixtures. Baseline captures and generated cases belong in tests, outside production line counts.

| Phase | Characterization and independent check |
|---|---|
| 1. Primitive and clause engine | Keep the independent oracle in `types/algebra/naive.test-kit.ts` and the oracle sweep. Add the integer probe above, duplicates and permutations, huge positive/negative literals, and holes through successive nonnegative integers. Cover String `""`, `"z"`, `"aa"`, finite Bool, None, Unit, Float, conflicting positives and an excluded base. Compare exact samples and all four query answers, including recursive pairs, tuple products, an empty factor alongside over-budget input, and existing forced-budget examples. Check runtime on the existing algebra/profile workloads for regression from extra allocations. |
| 2. Contracts and structural reads | For every ordered pair of answer states and both budget policies, check collapse, negation, conjunction, disjunction, the first witness including falsy values, and which callbacks run. Preserve interned equality. Compare structure, spelled and stable keys byte-for-byte for reordered unions/traits, recursive graphs, packs and aliases. Test reordered fields, references and packs, ordinary and special variance positions, equality versus constrained-fitting order, and declarations with bound Self and deeply nested matches. |
| 3. Pattern projection | Exercise `laws.test.ts`’s reconstruction from constructors plus `walk/takes.test.ts`, `exhaustiveness.test.ts`, `type-patterns.test.ts` and `test/unions/difference-patterns.test.ts`. Compare exact missing-case examples, overlaps and spans for an inhabited unnameable value, a fully excluded space, guarded tuples, arrays with open tails, a named refusal, nested unions, and recursive subjects. Check budget, partial and undecided meets separately. |
| 4. Traits, body checks and lowering | Check whole-union vs per-member requirements, one vs mixed requirement tie, own vs derived witness, incompatible associated types and several variance-related instantiations. Use `witness-closing.test.ts`, conformance tests and `test/unions/any-variance.test.ts`. Compare semantic/as-written and concrete types for an open generic that collapses on substitution, excluded literals and JSON validation. Use body facts’ `instantiation.test.ts`, `test/unions/layout-at-instantiation.test.ts`, lowering type-table tests, and run representative compiled programs. Verify the reader guard’s positive and negative controls. |
| 5. Fitting and undo | Pair clear success, rejection, pending, over-budget and several-member matches with a failed first candidate and a successful later candidate. Snapshot bounds, revisions, advice and diagnostics before/after nested trials, including rollback after an inner commit. Compare each permutation with the corresponding old result. Check literal advice, receiver vs plain call, shape conversion, forced budget retries, return conversions and final overload diagnostics. Run `notes.test.ts`, `not-yet.test.ts`, `inference-laws.test.ts`, `fitting-order.test.ts` and `question-budget.test.ts` plus end-to-end corpus checks. |

## Limits on merging apparently similar rules

- Input size (`measures.ts`, depth 100 or 20,000 distinct types), descriptor growth, and the solver’s work/depth stops are separate. `chosenWithBudgetHolding` currently gates a second choice on the first measure. An input can fit the size measure while search consumes its step budget. Collapsing these or replaying every failure changes where 5381 is emitted. Preserve the retry and its trigger during the shrink.
- `isOpaque` identifies a parameter, variable or computed type. `reducesOnceKnown`, `awaitsInstantiation`, `waitsOnFinding`, `layoutDecided` and `isTestedNow` ask different questions about normalization, free variables, layout or runtime tests. A single “open” flag cannot replace them. Keep B162/B172 pattern cases and the literal receiver/settling cases B182/B185 as characterization cases wherever applicable. [Tracker](../../tracker.md)
- `unionMembers` unfolds a recursive alias **to expose a union**, retaining the recursive node if its body is not a union. A general `membersOf(unfolded(x))` substitution would expose other recursive bodies. `withoutDifferences` retains named and written forms where ordinary substitution may normalize them. Preserve those identities.
- Algebraic inclusion asks whether one set lies inside another. A conversion can rebuild a value, open a trait object, fit by-reference slots or produce an async wrapper. Pattern reachability with a guard, layout for a live value, and exact coverage have different answers even on the same type. Only the shared decomposition belongs in the engine.

## New source-level findings

The following programs use the normal checker with the standard library at `ce74b76a`. The [tracker](../../tracker.md) records the open findings. Phase 5 closes B190 and records the distinct repeated-trait candidate ordering as B191. They require independent correctness decisions. The refactoring forecast assigns no line savings to fixing them.

**B188. Compound trait inference re-enters a declaration still being computed.**

```ista
trait Source<T> { fn read(self: Self) -> T }
trait Flag { fn flag(self: Self) -> Bool }
type Element<D> = match D:
  case any(Source<infer T> & Flag): T
  case _: String
fn f(x: Element<any(Source<Int> & Flag)>) -> Int: x
```

The checker throws `An entry was reached again while it computed, in a table with no stand-in.` Both trait orders throw. Changing the pattern to `any(Source<Int> & Flag)` and its result to `Int` checks cleanly. The read cycle passes through `Aliases.typeMatchOf`, `casePatternOf` in implied constraints, and type-parameter computation. A repair needs a semantics for this in-progress read. Returning an unconditional success or pending result would also change other reads.

**B189. The path to a variant trait instantiation changes which pack witnesses fit.**

```ista
trait Source<T> { fn read(self: Self, a: Int, b: String) -> T }
struct S {}
fn read<...P>(self: S, ...args: P) -> Int: 0
fn narrow(s: S) -> any(Source<Int>): s
fn via(s: S) -> any(Source<Int?>): narrow(s)
fn direct(s: S) -> any(Source<Int?>): s
```

With each conversion checked independently, only `direct` reports 5101 on `s`. Changing the witness to `fn read(self: S, a: Int, b: String) -> Int: 0` makes all three check cleanly. Compare `met-instantiations/witness-bindings.ts` with ordinary witness selection's pack binder.

**B190. Failed bindings are observable through diagnostics.**

```ista
trait Need { fn read(self: Self) -> (Int, String) }
struct S {}
fn read<T>(self: S) -> (T, Bool): panic("never")
fn take<T is Need>(v: T) -> Int: 0
fn f(s: S) -> Int: take(s)
```

Baseline reports 5101 on `take(s)` and identifies the witness result as `(Int, Bool)`. An in-memory change making exact matching transactional instead reports 5100, unable to infer `T` for `read`. Both reject the program. The partial binding also reproduces at the inference entry with a fresh type variable, independent of witness selection.

Phase 5 measures two observations for B190. During a tentative exact comparison, conformance can read every binding available after the baseline comparison, including an inferred prefix of a rejected result. After the probe returns, each live bound has its pre-probe value. An ordinary successful exact match still commits its bindings. In the 90-by-90 universe, 18 ordered pairs exposed a difference in live bindings after failure, across 30 probes in the forward, reverse and match-then-reverse sequences. All 30 partial binding observations match the baseline during the tentative read. Source parity includes 5101 with the witness result `(Int, Bool)`, subsequent overloads, and the two existing B191 candidate orders. In a by-reference argument, an inferred prefix can explain a 5001 mismatch for that argument or a 5100 conflict with the following argument. A candidate collects this evidence across all of its arguments and commits bindings only when accepted.

## Verification of the larger review

Two disjoint baseline suite selections completed on Node 24.9.0, Vitest 5.0.5. Together **23 files passed, with 517 tests passed and one skipped**. They covered field laws, mapped types, field loops, keyed places, fact instantiation, type identity, algebra and inference laws, exhaustiveness, conversions, deferred union relations, difference and trait patterns, parameter patterns, ruled-out cases and rest patterns. These were review-time tests on the existing compiler. The implementation gates in the plan still require `npm run verify` for each landed phase.

A separate corpus replay ran all 82 registered match-containing programs selected by the matrix scout. The 109 ordered diagnostics agreed byte for byte between baseline, the combined row/search replacement, and that replacement with the direct remaining-member query. The digest over filenames, codes, severity, messages, spans, related sites and order was `9fc8a420be169814551ed88c5bff3a0866b6f955b9a1d3ad15a0b8dce8736d9d`. Replacement experiments were in memory. Other systems have representative probes and replacement budgets only.

## Recovered replay inputs

The following inputs were recovered from the original experiments. Capture ordered results on `ce74b76a` before comparing a candidate.

- **18 concrete record types.** Start with `universe().types.filter(isStructType)`. For each type, obtain its ordered field names from `checker.fieldsOf`, append `x, y, v, n, put, absent` in order and deduplicate. Compare each named lookup with `rules.fieldType`, including absence. Compare `rules.keysOf` against the union of unexcluded field-name literals for the empty exclusion list, each singleton, and the full list. The control is 109 lookups and 145 key queries, compared by `sameNormalForm`. For the open-key experiment, take the universe's `S` and compute its keys excluding each of `[], [x], [y], [x,y], [z,x], [x,y,z]`. Append the first `keys` member from each result, then deduplicate by `typeText`. Across the six remaining types, 10 of the 36 ordered `isKeyWithin` answers differ from a definite yes to ordinary inclusion. [Row evidence](systems.md#record-fields-and-symbolic-key-sets)
- **82 source programs.** Concatenate `runPrograms` and `invalidPrograms` from `test/corpus/programs.ts`. Filter on `/\bmatch .+:$/m.test(program.text)`, then sort on `name.localeCompare`. Check each text as `main.ista` with `stdProgramOf`, `checkedAfterStd` and `diagnosedAt`. Feed SHA-256 the UTF-8 JSON of `[name, diagnostics.map(d => [d.code, d.severity, d.message, d.span, d.related])]` for each program, with no separator. The digest above is the baseline control.
- **20,000 matrix analyses.** The initial unsigned 32-bit seed is 220911. Each draw updates it with `(Math.imul(1664525, seed) + 1013904223) >>> 0`. A draw `idx(n)` returns `Math.floor(seed / 4294967296 * n)` after that update. Cycle subjects through `open, bool, pair, triple, array, rec, zero, rgb`. Their signatures in order are open, `t | f`, `tuple(bool,open)`, `tuple(bool,bool,bool)`, an array of bool, `nil | cons(bool,rec)`, an empty signature and `r | g | b`. The constructors and argument order are literal.
  - At depth zero produce a wildcard without a draw. Otherwise draw `idx(8)`. Values 0–3 select nothing, wildcard, guard and a binary alternative of two recursive draws, respectively. For other values, open and zero produce constructor `'x' + idx(3)`. An array generates a prefix of `idx(3)` recursive bools, then a suffix the same way, then `hasRest = !!idx(2)`. Other subjects choose `idx(signature.length)` and generate its child arguments in order. All recursive calls decrease depth by one.
  - Generate `idx(8)` cases per subject, each with a depth-four shape followed by `guarded = !idx(4)`. Draw `idx(3)` for the outside shape. A nonzero result means nothing, otherwise generate at depth three. Replace the outside shape with nothing for an array subject or if the generated shape contains a guard. Record `missing`, `unreachable`, `ruledOut` and the ordered signature reads per analysis. [Baseline counts](systems.md#pattern-heads-narrowing-and-exhaustiveness)
- **6,850 recursive roots.** Use the baseline `groups` arbitrary in `types/identity/recursive-types.test-kit.ts` with `fc.sample(groups, { seed: 240902, numRuns: 3500 })`. For each group, close the original, its `duplicated` version and its bodies built with `Bool`. Compare keys at the same root index after duplication and substitution. Bind both `open` and `selfOf('holds').declaration` to `Bool`. The independent bisimulation comparison pairs original root `i` with duplicated root `(i + 1) % duplicatedRootCount`. Also record the identity key, spelled key and text before and after substitution. The independent laws' existing disagreements are described in [the recursion evidence](kernel.md#recursive-identities-and-labelled-declaration-graphs).
- **144 alias programs.** Define six spellings of `X` in order as `X`, `X?`, `(X, Int)`, `Array<X>`, `X | Bool` and `keyof(X)`. In three nested loops run `i = 0..5`, `j = 0..5`, `k = 0..3`. Declare `A<T>` as spelling `i` of `B<T>`. Declare `B<T>` as spelling `j` of `B<T>` for odd `k` and `C<T>` for even `k`. Declare `C<T>` as spelling `k` of `A<Bool>` for `k >= 2` and `A<T>` otherwise. End each program with `fn holds(a:A<Int>, b:B<Int>, c:C<Int>): ()`. Read the three parameter kinds, texts and identity keys, then the ordered diagnostic codes and messages. The baseline returned 432 parameter observations and 193 diagnostics.

## Phase 6 replay inputs and results

These comparisons use Node 24.9.0, the frozen compiler at `ce74b76a` and the same input ordering in a fresh process for each tree. The fixtures are deterministic. There is no random seed.

| Replay | Inputs and observations | Baseline SHA-256 |
|---|---|---|
| Concrete parts | From the 8,100 saved universe pairs, select the 34 with a child-pair list. Compare the ordered source and destination type texts of every child for the selected conversion. | `491696cb81ff2e7aee5cd220d0b94bbd9ef93b1d7222ccf9a2db144f65d63aa8` |
| Checked programs | 25 programs, 138 generic or instantiated body views, 331 records. Compare each selected fit, the union member and target before and after substitution, ordered lifetime witnesses, test and binding paths, field reads and closure types. Compare ordered diagnostics and, for all 23 runnable programs, the encoded Definition hash, constant table and runtime outcome. | `9a6dfb0423f1d7d10b0d57b002a1b685eb8ebbbed3d0e804daa0c01db091eb25` |
| Fact slots and layout | Substitute the universe’s `T` with `Int - 0`, recursive `L`, `Int` and `String`, once by settling and once by instantiating. Observe fields, chains, assignments, pattern tests and bindings including their paths, and function captures. Compare layout changes on all 110 universe fits with a value conversion other than `none` or `undecided`. | `b9c260f36e2525e499e9e0316b09e522bd519d8f307b1a68d0a11850464019d2` |

The source replay selects these registered `test/corpus` programs in order: `run/variance`, `run/variance-constants`, `arguments/async-fits`, `unions/collapse-fits`, `unions/collapse-patterns`, `unions/conversions`, `generics/phantom-recursive-alias`, `packs/packs`, `packs/witnesses`, `computed/field-loop-pass-types`, `computed/type-field-loops`, `trait-objects/variance`, `trait-objects/fields`, `closures/constants`, `shapes/conversion` and `values/field-defaults`. Nine focused inputs follow. A host passes a payload through a covariant extern struct (42). A split product exercises both tuple arms (6). A generic undecided conversion checks its caller’s disposable witness (5723). The remaining inputs exercise a tuple-difference constant (1), a refused member constant (5026), converted map values (31), empty constant collections (0), a forwarded reference beside a converted parameter (42), and an empty enum variant.

The frozen source texts, drivers and observations are retained in the shared baseline cache, independent of phase and examiner worktrees. To replay from either checkout, run the following with that checkout’s dependencies. The NDJSON input for the universe uses the order documented above. Output files use compact UTF-8 JSON with bigint values spelled as decimal strings ending in `n`.

```sh
export P6_PROBES="$(git rev-parse --path-format=absolute --git-common-dir)/info/type-algebra-shrink/ce74b76a/phase6"
node --import ./scripts/ista-text-hook.ts --input-type=module - replay < "$P6_PROBES/replay.mjs"
node --import ./scripts/ista-text-hook.ts --input-type=module - replay < "$P6_PROBES/slots-layout.mjs"
for observation in parts programs slots-layout; do
  cmp "$P6_PROBES/baseline-$observation.json" "$P6_PROBES/replay-$observation.json" || exit 1
done
```
