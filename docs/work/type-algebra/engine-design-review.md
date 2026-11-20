---
description: plan review of engine-design.md and engine-design-v2.md (proposal 21's type engine) against src/ and docs/reuse/; newest round on top, each earlier finding with its status — read before revising the engine design or planning its phases
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, review, proposal-21]
---

# Review: `engine-design.md` (round 1) and `engine-design-v2.md` (rounds 2–4)

# Round 4: `engine-design-v2.md`, revised for round 3

```
REVIEW: plan
VERDICT: approve
```

Round 3 is resolved. The design is ready for planning. Two nits are left, fixable while planning.

## Round 3 status

| Finding | Status |
| --- | --- |
| R3-1 absorbing step sequencing | resolved: step 1 moves `normalizedMembers`, `absorbingMember`, `literalBase` and `baseOf` down unchanged; step 4 drops the absorbing step with `meets` (2.3, 12) |
| R3-2 lazy tables crash takeover | resolved: `algebraTables(rules, table)` is registered by `programTypeRules` when the checker is built, the seam carries no state, and the answers are interned constants (3.1, 3.6) |
| R3-3 unfolding in `instantiationBy` | resolved: the base `substituted` is shared by every path, `concrete` is `unfolded ∘ substituted`, and the strip is in `substituted` (8, 12) |

## Nits

- R4-1. **The stand-in must be the interned constant.** 3.6 writes the re-entry stand-in as the
  literal `{ kind: 'notYet', cause: 'pending' }`. Replay compares answers by identity, which is why
  they are interned (3.1), so a fresh literal reads as a changed answer every time. Write
  `pendingAnswer`, and make the budget path return `budgetAnswer` likewise.
- R4-2. **One naming scheme for the constants (E).** `yes` and `no` sit beside `pendingAnswer` and
  `budgetAnswer`. Name them alike, for example `yesAnswer`, `noAnswer`, `pendingAnswer` and
  `budgetAnswer`. Bare `yes`/`no` are also easy to shadow at call sites.

- R4-3. **Cohesion by feature: `algebra/literals.ts` and `algebra/members.ts` hold no algebra
  (v2 1.3, 3.2, 4.4).** `literalsBase`, `hasOneValue` and `hasMember` never touch the descriptor or
  the seam. They are structural helpers over `membersOf`, `baseOf` and keys. Drop them below the
  algebra:
  - `hasOneValue` (only `type/` imports) goes to `type/primitives.ts`, beside `literalBase` and
    `baseOf`;
  - `hasMember` and `literalsBase` compare by `typeKeys` (identity, rank 2), so `type/` (rank 1)
    can't hold them. Their lowest home is `identity/`, beside `sameNormalForm`.

  Then both files go away, and the algebra's surface shrinks to `algebra/index.ts` alone.

## QUALITY — filed as debt

None.

## ARCHITECTURE DOC

v2 §14 is complete.

# Round 3: `engine-design-v2.md`, revised in place

```
REVIEW: plan
VERDICT: changes required (two small fixes, then approve)
```

All of round 2 is resolved. Two new issues come from the fixes themselves: a crash in the
lazily-built entries tables, and the absorbing step dropped in two different steps.

## QUALITY — must fix

### R3-1. B.5 (structure before behaviour) — the absorbing step is dropped in step 1 and again in step 3 (v2 1.1, 2.3, 12)

- 1.1's move table, which step 1 carries out "with no behaviour change", moves `normalizedMembers`
  down "without its `rules` parameter and its absorbing step". Step 3 says "the rules-free core
  moved down without its absorbing step" as well.
- Dropping it in step 1 changes verdicts. Today `closeRecursive` absorbs while the graph is still
  open, through `TermGraph`'s real rules (`recursive-terms.ts:347`). The replacement, absorbing
  after closing in `recursiveOf`, only arrives in step 3. In between, recursive unions keep members
  an `any` member takes whole today.

Fix: in step 1, move `normalizedMembers` and `absorbingMember` down unchanged. Both import only
`type/` and read the program through the seam's existing `absorbs`, which is a legal downward
dependency. That alone ends `identity/`'s upward import. Take `baseOf` down with them into
`type/primitives.ts`, beside `literalBase`. `absorbingMember` needs it, and it maps a literal to
its primitive, which is representation, not algebra. Step 4 then drops the absorbing step, when
`meets` replaces `absorbs` (1.2) and `unionOf`/`recursiveOf` take the merge over. Remove the
duplicate from step 3.

## CORRECTNESS

R3-2. **Lazily built algebra tables crash revision takeover (v2 3.6).** The algebra builds its
tables on first use, `memo(tablesByRules, rules, () => rules.table(…))`. Takeover replays a
previous revision's log and looks each read table up by name in the *new* revision:
`this.#tables.get(name) ?? unreachable('No table is named …')`
(`foundation/structures/entries/index.ts:307`).
- Example: a body entry from revision 1 read `below`. Revision 2 verifies that body before
  anything in revision 2 has asked the algebra a question. `below` isn't registered yet, so
  takeover hits `unreachable`.

Fix:
- Register the algebra's tables when the checker is built. `programTypeRules` calls one algebra
  export, such as `algebraTables(table)`, and the algebra keeps the result in its memo keyed by
  rules.
- Give each table an `equal` for `Answer`. The default `Object.is` fails on fresh `{ kind: 'yes' }`
  objects, so every replay would recompute. Intern the three answers as constants instead, if
  that's preferred.

R3-3. **"Substitute-and-unfold" for every path of `instantiationBy` may not be behaviour-neutral (v2
8, 12 step 1).** Today only `concrete` unfolds: `unfolded(substitute(…))`. The six direct paths
(`fit`, `pattern`, `target`, `assigned`, `function`, `passes`) substitute without unfolding.
Unfolding them in step 1 changes the `kind` lowering sees for a recursive type in a `Fit`, a pattern
test or an assigned part, from `recursive` to its unfolded union. The key is the same, but the code
path may not be. Fix: one base, `substituted` (substitute, then strip once differences exist), used
by every path. `concrete` stays `unfolded ∘ substituted`, as today. The edge still has one strip,
and step 1 changes no behaviour.

## Round 2 status

| Finding | Status |
| --- | --- |
| R2-1 entries, not a memo | resolved (3.6, 1.2 `table`); a new crash in how the tables are built: R3-2 |
| R2-2 per-form variance table | resolved (`type/form-variance.ts`, 4.5) |
| R2-3 rules-free core and `literalBase` | resolved as the end state (2.3); its sequencing is R3-1 |
| R2-4 recorded decisions | resolved (3.1) |
| R2-5 edge strip | resolved (8, step 1); its composition is R3-3 |
| R2-6 function meets | resolved (3.3) |
| R2-7 `enumsExpected` | resolved (1.1) |
| R2-8 shared ranks, one `simpleMark` | resolved (1.1) |
| R2-9 raw `any` sites | resolved (4.5, 12) |

## QUALITY — filed as debt

None.

## ARCHITECTURE DOC

v2 §14 holds. Add that the algebra's tables are registered when the checker is built (R3-2).

# Round 2: `engine-design-v2.md`

```
REVIEW: plan
VERDICT: changes required
```

v2 answers round 1 closely. Of the 12 quality findings, 8 are resolved, 3 are partly resolved and
1 is reopened. Every correctness finding and every nit is resolved. What's left is narrower than
round 1, but five items are still structural.

## QUALITY — must fix

### R2-1. Single source of truth (entries' read log) — the per-program `memo` hides seam reads from the entries tables (v2 3.6)

This reverses my own round-1 advice (finding 3, first bullet), and v2 followed it. The plain
`memo(answersByRules, rules, …)` is wrong for answers that read the seam.

- An entry logs the reads it makes while it computes, and a later revision takes the entry over by
  replaying that log (`foundation/structures/entries/index.ts`). A memo hit makes no reads, so the
  entry that hits it logs nothing.
- Example: bodies B1 and B2 both ask `isBelow(Foo, any(Show))`.
  1. B1 computes it, reading the `meets` entry.
  2. B2 hits the memo, so its log has no `meets` read.
  3. An edit in another module removes `impl Show for Foo`.
  4. Revision 2 replays B2's log, finds nothing changed, and takes B2 over with "yes". The misfit
     diagnostic is never reported.
- The codebase keeps every per-program answer this way: 73 `entries.table(…)` calls, and no plain
  memo in `wiring/program/` or `resolution/conformance/`. v2 also drops today's incremental
  `absorbed members` table (`program-type-rules.ts`) for this memo.

Fix: keep the answers that read the seam in entries tables. The seam provides a generic factory,
for example `TypeRules.table(spec)` returning a foundation `EntryTable`, so nothing private to the
algebra crosses the seam. The algebra builds its tables lazily:
`memo(tablesByRules, rules, () => rules.table({ name: 'below', … }))`.

This fits v2's rules as they stand:
- only top-level answers become entries, which is 3.6's rule that no answer reached under an open
  assumption is kept;
- a question reached again through the seam (`meets` → conformance → `unionOf` → `isBelow`) answers
  the table's stand-in, `{ kind: 'notYet', cause: 'pending' }`.

Cost if unfixed: the language server keeps stale verdicts after edits in other modules, and nothing
fails until someone hits it.

### R2-2. Stable dependencies — the per-form variance table sits above its readers (v2 4.5)

4.5 puts the structural table (tuple items covariant, parameters contravariant, marks and
sendabilities ordered, packs contravariant) in `variance/` (rank 5). Two of its readers can't
import it from there:
- **The algebra (rank 4):** 3.4's function atoms order "parameters reversed, then mark and
  sendability by their order", and products are covariant. Without the table, the algebra
  hard-codes a sixth encoding of variance, which is what note 6 removes.
- **`parts/widening.ts` (rank 5):** it widens "by variance". `variance/variance.ts` already imports
  `parts/type-parts.ts` (`parametersIn`), so `parts` ↔ `variance` becomes a folder cycle.

Fix: the per-form table is knowledge at the representation level. Put it in `type/` (rank 1),
beside `mark-orders.ts`, whose orders it names as its "ordered" entry. `variance/` keeps the
per-declaration fixpoint (`varianceOf`, through the seam).

### R2-3. Normalize at construction, in one place — the "rules-free core" isn't rules-free, and its helper moves up (v2 2.3, 4.4)

- 4.4 says `normalizedMembers` moves down "unchanged, as the rules-free core". Today it takes
  `rules: MemberRules` and ends with `absorbingMember` (`unions/union-members.ts:59–76`), which is
  the program-reading merge of an `any` member. Moved unchanged, the rules come with it, and
  `closeRecursive` keeps absorbing mid-graph through `TermGraph`'s real rules
  (`recursive-terms.ts:347`). That contradicts 2.3's "merging by inclusion applies only to closed
  types".
- `mergedLiterals` in the core calls `literalBase`. 4.4 moves `literalBase` up to
  `algebra/literals.ts` (rank 4), so the core in `type/` (rank 1) would import upward.

Fix:
- The core drops its `rules` parameter and its absorbing step. The absorbing step becomes part of
  `unionOf`'s merge by inclusion.
- `TermSource.rules` goes, along with `canonicalKey`'s `absorbs: () => false`.
- `literalBase` moves down with the core, for example into `type/primitives.ts`, next to
  `primitiveType`.

### R2-4. One representation per meaning — flow's "not fixed" is not "not yet" (v2 3.1)

3.1 replaces "the `boolean | undefined` of `decidedAt` and `decidedOf`" with `Answer`. `decidedOf`
is "the value an `if`'s condition always has, by its operands' types; undefined when not fixed"
(`surface/checked-body.ts:375`, read by lowering and flow). Undefined there means "decided by no
type": `if x > 3` is never fixed. That is not "depends on a type not known yet", and neither
`pending` nor `budget` describes it. Folding it into `NotYet` is the punning AGENTS forbids, on a
surface contract that lowering reads.

Fix: keep `boolean | undefined` for recorded decisions. The one producer (`checkCondition`,
`constructs/expressions/control/control.ts:58`) maps `yes`/`no` to `true`/`false`, and `notYet` to
`undefined`, where it records them. `NotYet` stays the vocabulary of type questions only, which is
what round 1 finding 6 asked.

### R2-5. Convert once at the edge — the edge strip covers only part of the edge (v2 8)

`instantiationBy` (`wiring/body/facts/instantiation.ts:73`) has one `concrete`, and v2 strips in
it. Only types, expected types, fields, iterations, chains and flows go through `concrete`. Six
paths call `substitute(…, rules)` directly and would keep their differences:
- `fit` (`substitutedFit`): `Fit` records, which lowering builds conversions from;
- `pattern` (`instantiatedPattern`): pattern tests, which `branchOnMembers` keys by member;
- `target`;
- `assigned` (`instantiatedPart`);
- `function` (`instantiatedFunction`);
- `passes` (`instantiatedPass`).

v2 leaves "the implementer confirms that lowering is that reading's only reader". It isn't:
`rules/computation/index.ts:304` reads it for compile-time defaults.

Fix: add a structural step to step 1. Every path in `instantiationBy` goes through one
substitute-unfold-strip function, and the strip goes there. Then state that computation sees
stripped types too, which suits it, since it runs values laid out as lowering lays them.

## CORRECTNESS

R2-6. **Function meets (v2 3.3) leave out the invariant positions.** The greatest lower bound is
sound for the positions that are ordered. But a by-reference parameter (`&T`) and a value
parameter don't order. `fn(&Int) -> Int & fn(Int) -> Int` must be empty, as must a pack against a
fixed arity. State it through the per-form table (R2-2), giving a parameter's mode the "same"
entry. Asyncness is a conversion, not inclusion, so `fn() -> Future<Int> & async fn() -> Int` must
follow the same rule.

R2-7. **`enumsExpected`'s readers (v2 1.1) leave out the editor.**
`editor/language-service/completion/expected.ts:17` imports it through the surface module
`types/fitting/expected.ts`. Move it into a module already on the surface, such as
`written/named-types.ts`, or list its new file there.

## Nits

- R2-8. **Shared ranks.** `checkerLayers` is a total order of folder prefixes, so ranks 3 (`text/`,
  `marks/`) and 5 (`parts/`, `written/`, `variance/`) each need an order. Today's imports allow
  `parts` before `written` and `variance`, and `text`/`marks` are independent; say so. Also,
  `mark-orders.ts`' `simpleMarkType` copies `function-kinds.ts`' `simpleMark`, a leftover of the
  layering gap. Once `function-kinds.ts` moves up, keep one `simpleMark`, in `mark-orders.ts`.
- R2-9. **Step 1 can only use constructors that exist in step 1.** `anyOf` arrives in step 3, and
  its "implied traits dropped" changes verdicts. So the raw `any` sites move to `anyOf` in step 4,
  and step 1 routes the rest through today's constructors.

## QUALITY — filed as debt

None. Every finding is in the design's own scope.

## ARCHITECTURE DOC

v2 §14's list still holds. Add to it:
- the per-form variance table in `type/` (R2-2);
- the algebra's entries tables, created through the seam's factory (R2-1);
- the single substitute-and-strip path in `instantiationBy` (R2-5).


# Round 1: `engine-design.md`

```
REVIEW: plan
VERDICT: changes required
```

Each finding below carries its status after v2: **resolved**, **partly resolved** (with what
remains, in round 2), or **reopened**.

The direction is sound: one algebra behind `TypeRules`, normal form at construction, joins and
widenings collapsed to one each, the kind tables. But the layer order it builds everything on
doesn't match the code, and the design adds new upward imports of its own. The cache plan conflicts
with the entries tables' contract. And several "merge into one" steps merge things that differ
today. Paths are under `src/compiler/checker/types/` unless they start with `src/`.

## QUALITY — must fix

### 1. Stable dependencies — the sublayer order (1.1) conflicts with today's imports and with the design's own changes

**Status: partly resolved.** v2's moves (1.1) fix all seven imports, but the order still has two new upward edges: R2-2 and R2-3.

§12.1 adds the sublayers as a "structural, no behaviour change" step. The current import graph
already breaks the proposed order in seven places, and some of those are folder cycles. Biome keeps
*files* acyclic, not folders:

| From (order) | Imports (order) | Where |
| --- | --- | --- |
| `type/` (1) | `identity/` (2) | `type/type-text.ts` → `identity/folding.ts` |
| `type/` (1) | `parts/` (4) | `type/type-text.ts` → `parts/type-children.ts`; `type/struct-constraint.ts` → `parts/substitution.ts`, `parts/type-parts.ts` |
| `type/` (1) | `fitting/` (6) | `type/function-kinds.ts` → `Pick<Fitting, 'qualifierOf' \| 'memberUnionOf'>` |
| `identity/` (2) | `parts/` (4) | `folding.ts`, `recursive-terms.ts`, `recursive-types.ts`, `type-keys.ts` → `parts/type-children.ts`; `recursive-types.ts` → `parts/computed-reduction.ts` |
| `identity/` (2) | algebra (3, today `unions/`) | `recursive-types.ts` → `unionOf`; `recursive-terms.ts` → `normalizedMembers` |
| `written/` (4) | `fitting/` (6) | `written/named-types.ts` → `fitting/expected.ts`; `written/key-types.ts` → `Fitting` |
| `variance/` (4) | `properties/` (5) | `variance/variance.ts` → `properties/handles.ts` |

The design then adds upward edges of its own:
- **`sameMark` → `sameType` (4.1).** `sameMark`'s readers are `type/type-text.ts` and
  `type/function-kinds.ts`, both in layer 1. `sameType` is in `identity/`, layer 2. The design says
  the sublayers allow the call. Its own table forbids it.
- **`TypeRules.meets` returns an `Answer` (1.2).** `TypeRules` is in `type/` (1), and `Answer` is
  defined in `algebra/` (3).
- **`recursive-terms.ts` calls `algebra.unionOf` (4.5).** That is identity (2) calling algebra (3).
  See finding 2.
- **`qualifierOf` stays on `Fitting` (1.2),** so `type/function-kinds.ts` still reaches layer 6.
- **The algebra needs `typeChildren`/`withTypeChildren`** to walk and rebuild types. 2.1 calls
  them representation-level, but they stay in `parts/` (4), above the algebra.

Fix: list the moves the order needs before claiming it:
- `type-children.ts` and `computed-reduction.ts` go to `type/`.
- `folding.ts` goes down to `type/`, or `type-text.ts` moves up.
- `struct-constraint.ts` moves up.
- `enumsExpected` and `isHandleDeclaration` move down.
- `qualifierOf` goes into the seam.
- `Answer` is defined in `type/`.

Make §12.1 a phase of those moves. Without that phase it can't land as written.

Cost if unfixed: the first phase stalls, or dependency-cruiser gets per-file exceptions. Then the
order exists on paper only, and the next `sameMark`-style workaround is back.

### 2. Normalize at construction, in one place — 4.5's single normal form can't be built as specified

**Status: partly resolved.** The split and `recursiveOf` (2.3) answer it, but the "rules-free core" isn't rules-free as moved: R2-3.

4.5 says `recursive-terms.ts` "renormalizes its unions with `absorbs: () => false`, a second
normalization", and should use `algebra.unionOf` instead. The code shows three reasons it can't:
- **Wrong member type.** `normalizedMembers<Member>` (`unions/union-members.ts:59`) is generic over
  a `MemberReading`. The term graph normalizes `Slot`s (leaves and terms in mid-minimization), not
  `Type`s, so `unionOf(members: Type[], rules)` can't take its place.
- **Keys would depend on the program.** `canonicalKey` (`recursive-terms.ts:417`) builds
  `rules: { absorbs: () => false }` on purpose: "keying a type takes no program's rules". A key is a
  function of the type alone, and lowering persists it as the table key (`lowering/tables/names.ts`).
  Routing keys through a rules-taking constructor breaks `sameType`, which takes no rules.
- **A real cycle.** `closeRecursive` must normalize the unions it flattens. Rule 4's merge by
  inclusion would then need `isBelow` over a graph that hasn't closed yet, while the algebra's
  descriptors need closed graphs.

Fix: split normalization explicitly. The rules-free core (flatten, error, `Never`, distinct, literal
merge) stays one generic function over `MemberReading`, which is what `normalizedMembers` already
is, and sits *below* `identity/`. The merge by inclusion is the algebra's, applied to closed types
only. State what `closeRecursive` does about inclusion. One option is to rebuild a closed graph's
unions through `unionOf` and close it again.

Example: `type A = (Int, A) | (Int?, A) | None` has a member below another only by inclusion.
Decide whether its graph merges before or after it closes, and confirm that its key stays free of
the rules.

### 3. Information hiding and single source of truth — the cache plan (3.4, 3.6) breaks three invariants

**Status: reopened.** The `seen` and `WeakMap` parts are resolved (3.4, 3.6). The fix I gave for the first bullet, a plain `memo` per rules object, was wrong, and v2 took it: R2-1.

- **The per-checker table "reached through" `TypeRules` (3.6).** The seam (layer 1) would expose,
  and `wiring/program/program-type-rules.ts` would build, a table whose types are private to the
  algebra. That breaks 3.4's "representation stays private" and puts state into a seam that docs/reuse
  says is "the rules … never stored". Use the codebase's own idiom instead:
  `memo(answersByRules, rules, () => …)` inside `algebra/`, keyed by the immutable rules object.
  Nothing threads through callers, and nothing leaks.
- **Entries tables combined with a `seen` argument (3.4, 3.6).** Entries promise that "an answer
  never depends on who asked first" (`foundation/structures/entries/index.ts`). An `isBelow` that
  is computed under a non-empty `UnfoldingPairs` assumption and then stored in an entry depends on
  its caller. That is the note-4 bug the design claims to avoid. Pick one mechanism. Either the
  questions are entries and re-entry answers the stand-in (no `seen`), or answers computed under
  assumptions aren't kept.
  Example: `isBelow(A, B)` with `type A = None | (Int, A)` and `type B = None | (Int, B) | String`.
  The inner `isBelow((Int, A), B)` is answered "yes" from the assumption. If a sibling branch fails
  the outer question, the stored inner "yes" is wrong for the next caller.
- **The descriptor is "memoized by its key" (3.4), but 3.6 says "keyed by the node".** A global
  `Map<string, …>` never frees, and identity numbers are never reused, so it grows with every
  language-server revision. Today's memos are `WeakMap`s per type object (`type-keys.ts` banner,
  `parts/type-parts.ts`). Also, 3.6's "normal form … reads no declaration" is false: `unionOf`
  reads `meets`, which depends on impls. Say which descriptor components are free of the seam.

Cost if unfixed: verdicts that change with the order code is checked in, unbounded memory in the
language server, and a seam that becomes a service locator.

### 4. No double standards, resolved wrongly — one `TypeRules.meets` merges three predicates that differ (1.2, 4.1)

**Status: resolved** (1.2, 4.2).

1.2 says `absorbs` and `meetsAny` both answer "every trait of this `any` is met". They don't, and
docs/reuse records the split as a one-way rule: "`mayHold` … variance included … never
`absorbingMember` for a test" (types-and-fitting.md, union units). The three predicates are:

| Predicate | Test | Through trait variance | `several` instantiations |
| --- | --- | --- | --- |
| `absorbs` (`trait-objects.ts:58`) | `meets(site, type, constraint)` | no (exact) | — |
| `meetsAny` (`:49`) | `metInstantiation(…).kind === 'met'` | yes | no |
| `mayHold` (`:151`) | `metInstantiation(…).kind !== 'none'` | yes | yes |

Set membership (Rule 1's `any(T)` row) is `mayHold`'s predicate. Conversion still needs a unique
witness. If fit's as-is case asks `isBelow` (4.2), a value with `several` matching instantiations
counts as "below" `any(Into<_>)`, and the `intoSeveral` misfit can no longer be reported, while
lowering has no single witness to build the `any` variant from.

Fix: define `meets` as membership (`!== 'none'`). Keep `metInstantiation`'s uniqueness as fit's own
check, made after `isBelow`. Record that union collapse now goes through variance. That reverses
the documented rule, so update docs/reuse in the same commit.

### 5. No double standards — two witness producers and two "case can't run" producers (3.1, 7)

**Status: resolved** (3.2 `sampleOf`, 7's two owners).

- **Witnesses.** `Emptiness.witness` is "used by exhaustiveness in place of `witnessText`'s shape
  walk where the algebra answers". That gives two witness builders and a fallback rule between them.
  Keep Maranget's `WitnessShape` and `witnessText` as the one witness. For an open leaf (a
  `difference` such as `Int - 0`), `witnessText` asks the algebra for a sample value. `isEmpty`
  then needn't build a witness on every call, normalization's hot path included. Make it two
  queries: `isEmpty` and `sampleOf`.
- **Unreachable cases.** Today three things fire:
  - Maranget's `unreachable` → `unreachableCase` (redundant against earlier cases);
  - `cantMatch` → `heldNoValue` (5422, the subject can't hold the pattern);
  - 5421 for conditions.

  7 makes `isEmpty(meetOf(remaining, covers))` the "one producer", where `remaining` is the
  difference of the earlier cases. Then a second `case Int:` on `Int | String` is unreachable by
  both tests. Name one owner: the algebra judges against the *subject* (5422/5421), and Maranget
  judges against earlier cases. Map each to the code it reports today.

### 6. No double standards — a third "not decided yet" vocabulary, and a consumer of it left out (3.1)

**Status: partly resolved.** Type-match is covered (3.1, 7), but v2 also folds flow's `boolean | undefined` into `NotYet`, which puns: R2-4.

`Answer`'s `notYet` arrives beside the existing ones:
- `resolution/type-matches/type-match-patterns.ts`: `'match' | 'fail' | 'undecided'`;
- `type-matches.ts`: `Type | 'undecided' | 'unmatched'`;
- `boolean | undefined` in `decidedEquality`, `decidedAt` and `decidedOf`.

Type-match's `'undecided'` has exactly `pending`'s meaning: "a type not known yet decides nothing".
And `resolution/type-matches/` appears nowhere in the design, though it decides set-like questions
with `sameType`, `isKnown` and `UnfoldingPairs`, and must see the new kinds.

Fix:
- Make type-match's undecided case `NotYet`.
- List `type-match-patterns.ts` among the switches that must handle `meet`, `difference` and
  `variable`.
- Decide how an exact `case Int:` treats `Int - 0`. It is reachable: `Select<Int - 0>` written, or
  inferred from a narrowed argument.

### 7. Cohesion by feature, and AGENTS' "no barrels" — what moves into `types/algebra/` (3.2, 4.4)

**Status: resolved** (1.3, 4.4). The one exception is `literalBase`, which must move down, not up: R2-3.

- **Re-exports.** "`types/algebra/index.ts` is the only entry", yet `baseOf`, `literalBase`,
  `hasOneValue` and `writtenLiteral` move to `algebra/literals.ts` and `algebra/members.ts`. Either
  `index.ts` re-exports them, which AGENTS forbids, or the checker surface lists those files too. Say
  which.
- **Not set algebra:**
  - `writtenLiteral(node: Expression)` reads syntax. It belongs in `written/` or the literal
    constructs.
  - `literalOrBase` (a literal's type given what is expected) is contextual typing, so it belongs
    in `constructs/expressions/literals`.
  - `insideOptional` (`unions/inside-optional.ts`) is a diagnostic for `?.` hints, and nothing maps
    it. `types/unions/` "dissolves", so place it in `constructs/expressions/access/`, where its
    callers live.

  "Moved unchanged" puts each of these in the wrong feature folder.

### 8. E (split behaviour-selecting booleans), deep modules — `narrowed(subject, cover, holds, rules)` (3.2, 10)

**Status: resolved** (3.2, 7 `Cover`).

- **It is a shallow wrapper.** It returns `holds ? meetOf(subject, cover) : differenceOf(subject,
  cover)`, selected by a boolean.
- **One cover can't express 7.** `coverOf` returns `{ covers, surely }`: holding meets `covers`,
  failing subtracts `surely`. With one `cover` argument, every caller must pick the right half, and a
  failed `x is Ok(1)` subtracting `covers` removes every `Ok`.

Fix: delete `narrowed`. Callers call `meetOf(subject, covers)` and `differenceOf(subject, surely)`.
Or make it `narrowed(subject, cover: Cover, rules): { holding, failing }`, which takes the pair.

### 9. Convert once at the edge — `withoutDifferences` spread over four lowering sites (8)

**Status: partly resolved.** v2 strips in one place, but that place doesn't cover every path: R2-5.

`reference`, `holdingOf`, `outOfUnion` and `branchOnMembers` each call `withoutDifferences`. The
fifth lowering unit that keys a union member by type will forget to, and lay out `(Int - 1) |
String` apart from `Int | String`, which is the same runtime value. Strip differences once, where
lowering takes a type from the checker (the facts table, or one layout entry), so no lowering unit
ever sees a `difference`. Then `reference` needs no `difference` case.

### 10. B.5 (structure before behaviour, never mixed) — §12's order

**Status: resolved** (12). A small follow-up is in R2-9.

- **"Structural, no behaviour change" includes behaviour changes:**
  - The variance table "settles" marks (invariant in `UsageWalk`, ordered in fitting) and packs,
    which changes verdicts (open point 10).
  - The single `meets` changes verdicts too (finding 4).

  Move both to step 3, each with its behaviour rows.
- **The `variable` kind's migration has no step.** Step 2 is "no caller yet", but replacing the
  `{ ...parameter }` twins and `standingFor` (`inference/variables.ts`) does have callers. Give it
  its own structural phase before step 6.

### 11. One representation per meaning — the `variable` kind can't hold a placeholder (2.1)

**Status: resolved** (2.1).

The design gives `variable` the fields `site`, `standing` and `within?`, says inference alone
builds it, and says it replaces "the fake `Placeholder` declaration kind". A placeholder has no
declaration to stand for: it is keyed by an `Expression`, and `rules/placeholders.ts:25` builds it,
not inference. Either `standing` turns optional and punned, or the placeholder survives as a
parameter. Fix: give the origin its own variants, `{ of: 'parameter'; standing } | { of:
'expression'; node }`, and list `rules/placeholders.ts` as a builder.

### 12. E (rename when semantics change) — `sameType` after 2.2

**Status: resolved** (2.2).

After 2.2, `sameType` means "same structure up to a partial normal form", not "same type".
`(Int | String, Bool)` and `(Int, Bool) | (String, Bool)` (unfactored) are one type but not
`sameType`. The design leaves 104 callers to be sorted into "semantic" and "identity" uses with no
rule for sorting them. Rename it for what it now answers (`sameKey`, `sameNormalForm`). State the
criterion: a table or cache key, or lowering, means identity; a verdict a user sees means
`equivalent`. Then a semantic caller of the key reads as wrong at a glance.

## QUALITY — filed as debt

None. Every finding is inside this design's own scope and gets fixed in the design.

## CORRECTNESS

1. **[resolved: no factoring, greenfield, 8]** **Normal-form changes alter lowering's layout and persisted keys (2.2, 3.2, 8).** A union lowers
   to one enum entry per member, keyed by member table keys (`docs/arch/definition.md`, the type
   table). Factoring `(Int, Bool) | (String, Bool)` into `(Int | String, Bool)` turns a two-variant
   enum of tuples into a tuple holding an enum. A value entering the union changes from `intoMember`
   to a part-by-part rebuild. The table keys of every such type change, and so do the keys of unions
   newly merged through variance (finding 4). 8 is silent on both. Also state whether persisted
   snapshots across this change matter (greenfield or not, B.1).
2. **[resolved, with a gap: R2-6]** **"A meet of concrete types always reduces" (3.3, 8) is unproven for function types.**
   `fn(Int) -> Int & fn(String) -> Int`: neither is below the other, and 3.4 says a function atom is
   never empty. Under CDuce's reading this is an overloaded, inhabited, irreducible meet, and it
   would reach lowering, contradicting 8. Fix with a rule: one function type per value, so
   incomparable atoms are disjoint and the meet is `Never`. Or make `&` of function types an error.
3. **[resolved: 3.4]** **`isBelow` and coinduction.** Emptiness assumes "empty" on re-entry, and `UnfoldingPairs`
   assumes "holds". That's consistent only if `isBelow(a, b)` runs as `isEmpty(a - b)` under one
   guard. Don't call `UnfoldingPairs.relate` and the emptiness guard as two nested guards over one
   pair.
4. **[resolved: 1.2]** **The slimmed `Fitting` (1.2)** keeps `shapeOf`, `metInstantiation` and `qualifierOf`. It loses
   `proposedInstantiations` (inference's `any` relating) and `Futures`, both still needed. The
   "unchanged" row of `TypeRules` omits `matchType` and `isKeyOf`.
5. **[resolved: 3.2, 7]** **`heldNoValue` is the diagnostic 5422**, not a check that `isEmpty` replaces (3.2). Its producer
   is `cantMatch` (`constructs/expressions/control/match.ts:47`).
6. **[resolved: 4.3]** **`joinOf(types, context)` (4.3)** is the only function taking `context`. It needs fitting
   ("below or converts into"), so name it `fitting: Fitting`.

## Nits

**Status: all resolved** (3.2, 6.2, 1.2, 14).

- **The `None` helpers** (`optionalOf`, `presentPart`, `mayBeNone`) beside `unionOf`,
  `differenceOf` and `isEmpty` give two spellings of one question. Keep them, but record in
  docs/reuse that they are the only way to spell `None` questions.
- **A `CallSystem` that also serves a block** (6.2) no longer names what it is. Rename it in the
  same change, for example `ConstraintSystem`.
- **`type/type-rules.ts`'s banner** says `program-checker.ts` implements the seam. It's
  `program-type-rules.ts`. The design edits this file, so fix it then (scout rule).
- **Reuse `Pick<TypeRules, …>`** for the algebra's narrow needs, as `MemberRules` already does
  (`union-members.ts:45`), instead of making every function take the whole seam (ISP). The seam is
  growing to 13 members.

## ARCHITECTURE DOC

**Status: resolved.** v2 §14 lists these updates.

Needs updates once the design is revised:
- the `types/` row and Layers: the sublayer order, with the moves from finding 1;
- the algebra as the owner of set questions, and `identity/` as owner of keys only (finding 12);
- the normalization split, rules-free core versus inclusion merge (finding 2);
- the checker surface: `types/algebra/` entries without re-exports (finding 7);
- the layout boundary where lowering strips differences (finding 9).

docs/reuse/types-and-fitting.md: replace the `absorbingMember`/`mayHold` one-way rule (finding 4),
and the `holds`, `commonType`, `remainingType` and `presentType` lines, in the commits that delete
those units.
