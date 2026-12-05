---
description: merge review part 3 of 4 for type-conditions (proposal 22) — checker outside types/ and resolution/, binder, parser, syntax; read before acting on its findings
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-05
last_updated: 2026-12-05
tags: [type-conditions, review, merge, proposal-22]
---

# Merge review, part 3: checker (outside types/, resolution/), binder, parser, syntax

This is a second opinion, not an instruction. Check each finding yourself before acting on it.

```
REVIEW: merge (part 3 of 4)
VERDICT: changes required (three small, mechanical fixes; the rest is debt)
```

Diff `47a7fc531..type-conditions`. I read the syntax, parser and binder changes whole. In the checker I
read the `conditions/` resolver, `type-parameters/`, declarations, narrowing (`holders.ts`,
`evidence.ts`), decisions (`surface/body/decisions.ts`, `instantiated-decisions.ts`,
`flow-decisions.ts`, `decided-conditions.ts`, flow builder), `match.ts`, `equality.ts`, variables,
names, optionals, contexts and the program wiring. `tsm cohesion` is clean.

On the whole this part is in good shape. One `ConditionNode` and one `TypeBinder` replace four
hand-built parameter syntaxes. `parseCondition` and `parseTypeBinder` are the only readers. The old
constraint records are gone: `StructConstraintModel`, `entryTraitsOf`, `associatedBoundsOf`,
`memberUnionOf` and `constraintsOf` have no remnant in my scope. The binder's or-pattern alternatives
are now one shared unit (`binder/constructs/alternatives.ts`), used by value patterns and type
cases alike. Q207 is properly closed: 6g's three `Never` guards are gone, replaced by decisions per
instantiation and one stop in `FlowBuilder` (`stopPastNoValue`).

## QUALITY — must fix

1. **Cohesion by feature / naming (E: rename when semantics change).** The resolver for every
   condition is filed under `constructs/declarations/type-parameters/conditions/`, and the
   `TypeParameters` class has become the program's condition store.
   - **Where the resolver lives.** `resolve.ts` and `reading.ts` resolve every site's condition:
     type `match` case patterns, `shape` declarations, nested positions, `any(…)` operands
     (`any-types.ts`) and binders. `case-checks.ts` (unreachable or `exactly`-union type cases) and
     `emptiness.ts` aren't about type parameters at all.
   - **Who imports it.** `bodies/index.ts` imports `resolveCaseCondition` from
     `../type-parameters/conditions/`, and `program-checker.ts` imports `resolveAnyType` from there.
   - **What the class holds.** `TypeParameters` (`type-parameters/index.ts`) now holds `#shapes`
     (declared shapes) and `#nested` (nested-position conditions) beside the binder tables and the
     constraint checks it had before.
   - **Fix.** Move `type-parameters/conditions/` up to `constructs/declarations/conditions/` (or
     `constructs/conditions/`), with `tsm move`. Split the condition tables (`#written`, `#bounds`,
     `#conditions`, `#shapes`, `#nested`) out of `TypeParameters` into a `Conditions` unit beside
     it. `TypeParameters` keeps `constrainLater`, `checkNoted` and the reductions.
   - **Cost if unfixed:** anyone looking for how a case pattern, a shape or `any(…)` resolves
     searches `type-parameters/`, the one folder its name rules out. Every later feature on
     conditions (key filters, closed shapes, `x is Stringable`) adds to the wrong home, and the move
     gets dearer each time.
2. **DRY.** The `Reading` record is built by hand five times:
   - `resolveBinderCondition`, `resolveCaseCondition`, `resolveDeclaredShape` and
     `resolveNestedCondition` in `conditions/resolve.ts`;
   - `resolveAnyType` in `conditions/any-types.ts`.

   Four of them repeat `stage: 'whole'`, `selfOf: parameterType`, `memberUnion: resolve`,
   `variablesOf: noVariables` and `reportsEmpty: true`, and differ in one or two fields.
   - **Fix.** Add one `readingIn(checker, module, overrides)` with those defaults, beside `Reading`
     in `reading.ts`, and spread overrides at each site, as `resolveEntryCondition` already does.
   - **Cost if unfixed:** the next field added to `Reading` (a seventh question a site answers)
     means five edits, and one forgotten default is a silent difference between sites.
3. **DRY.** `parseConditionType` (`parser/grammar/parts/types/conditions.ts`) re-implements
   `bareOperandOf` (`syntax/types/conditions.ts`) inline: one part, no relation, no other term, no
   other alternative.
   - **Fix.** `const operand = bareOperandOf(condition); return operand ?? { kind: 'ConditionType', … }`.
   - **Cost if unfixed:** the two definitions of "a bare condition is just its type" drift. Since
     the parser builds the node that the checker's `nestedConditionAt` later reads with
     `bareOperandOf`, a drift between them means a position the parser kept as a type would be read
     as a condition.

## QUALITY — filed as debt

The worktree is read-only, so these need entries in `docs/work/tracker.md` filed by the lead.

1. **Make illegal states unrepresentable (Step back).** `BinderSite` has three booleans
   (`isParameter`, `isKey`, `takesColon`), which allow 8 combinations, and only 3 are used:
   - a parameter: `T`, `F`, `T`;
   - a key: `F`, `T`, `F`;
   - plain (`infer`, an associated type): `F`, `F`, `T`.

   `isKey` short-circuits the other two. A `kind: 'parameter' | 'key' | 'plain'` union, with `named`
   beside it, removes the dead combinations and the `takesColon: false` that nothing reads.
   `mappedKey` and `loopKey` differ only in `named`.
2. **DRY / contain complexity.** `syntax/types/conditions.ts` holds four separate climbs up the
   ancestors, each with its own pass-through set and stop rule: `bracesSiteOf`, `inAnyShapeEntry`,
   `standsInCondition` and `conditionSiteOf`. One `climb(tree, node, passes, decide)` helper would
   hold the walk once and leave each rule as its stop predicate. They are correct today. This is
   about the next site kind added: it would have to be taught to four loops.
3. **DRY.** "Where `_` is the unnamed type" has two homes.
   - **The binder** decides it in `readsAsUnnamed` (`binder/constructs/types.ts`):
     `atNestedPosition || (bare part && bareReadingOf !== 'type')`.
   - **The checker** gets the same answer by structure: `bareCondition` and `writesCondition` each
     test `isUnnamedType` once they are reached.

   If the two ever disagree, the binder skips the name while the checker resolves `_` as a type, or
   the reverse. Move `readsAsUnnamed` into `syntax/types/nested-positions.ts` beside
   `isUnnamedType`, and have the checker's readers ask it.
4. **DRY.** In `reading.ts`, `bareCondition` and `extendsCondition` each walk
   `MeetType` / `UnionType` with the same shape: `joined(...map(self))` and `eitherOf(...map(self))`.
   A `readJoins(node, leaf)` would hold the join reading (Rule 2's "`&` and `|` read part by part")
   once. Only `bareCondition`'s `?` and its leaves differ.
5. **Readability.** `reportCoverage` in `match.ts` computes `openTypeBoundOf` and `literalsOnly`,
   runs `analyzedCases`, and then, on a miss, `literalsCoverBound` computes the bound and
   `literalsOnly` again and re-runs `analyzedCases` against the bound. Compute the bound once and
   pass it in. One rule, "literal cases are exhaustive over a bound only under `in`", then sits in
   one function.
6. **Ubiquitous language.** `checkPack` reports `packConstrained(name, 'constraint')`, so the
   message reads "takes no constraint". Proposal 22's word is "condition", and every other new
   diagnostic uses it.
7. **Shallow wrapper (deep modules).** `isBoundPart(part)` (`syntax/types/conditions.ts`) is
   `part.relation === 'extends'`, has one caller (the editor's completion) and adds no knowledge.
   Inline it.

## CORRECTNESS

Nothing found in my part that I could show breaks. Behaviour is QA's to verify, and the 6f/6g QA
reports cover it. Two questions, not defects:

1. In `FlowDecisions.testJoined`, the `and` side records `failing: []`. That makes
   `decidedByRoutes` treat the failing route as always running, which is sound: an `and` decided
   false still decides, and one decided true never does. I believe this is intended, so that
   `a and b` with both sides decided true per instantiation is never decided true. Worth one line
   in its TSDoc, since `or` is not the mirror image a reader would expect.
2. `FlowBuilder.stopPastNoValue` asks `holdsNoValue` of every computed value in every instance
   body. It is correct, but it costs one algebra question per expression per instantiation. If
   lowering time shows it, ask only where a value's type names an open key of the substitution.

## INTEGRATION (seams inside this part)

1. **Parser ↔ checker, nested positions.** Covered by must-fix 3. The parser's choice between
   `ConditionType` and a plain type, and the checker's `nestedConditionAt`, must agree on what a
   bare condition is. They do today, but through two definitions.
2. **Binder ↔ checker, `_`.** Covered by debt 3: two homes of one site rule.
3. **Decisions.** 6g's guards and 6h's decisions per instantiation meet cleanly: one `Decision`
   record per node, one `mappedDecision` for passes and instances, and
   `decidedByRoutes` shared by narrowing (`decidedBy`) and instantiation (`decidedByTypes`). No
   leftover duplication across the phase boundary.
4. **Diagnostic codes.** The codes in `diagnostics/conditions.ts` don't follow the plan's blocks:
   5880 (6b's block) is used for a Rule 6 `match` diagnostic (`withinMatched`), and 5881/5882,
   5890–5893 are interleaved in the file. The codes are unique, so nothing breaks. Since the plan's
   blocks are now history, order the file by code so the next free code is visible.

## ARCHITECTURE DOC

Accurate for this part today: "Resolved from syntax once
(constructs/declarations/type-parameters/conditions/)". Applying must-fix 1 needs that path updated
in `## Conditions (proposal 22)` and in the `constructs/` folder line, along with the
`docs/reuse/types-and-fitting.md` entries naming the folder.

## Root cause

The phases were cut by **site**: type parameters first (phase 2a's resolver), then case patterns
(3a), shapes (5a/5c), nested positions (6a) and `any` (4). Each phase extended the resolver where
the previous one had put it. The model the proposal sets up, one condition at every site, was built
correctly, but its home kept the name of the first site. Must-fix 1 and debts 1–4 all come from
this. Each is a rule that had one site when it was written, gained a second or third, and was copied
or extended in place instead of being lifted into the shared unit. The principle to carry forward:
when a unit gains its second kind of caller, rename or move it in that same change, before the
third arrives.
