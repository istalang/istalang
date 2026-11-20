---
description: review of proposal 21's phase 1 (structure) — the layer moves, the seam, the renames, the kind tables, the variable kind and lowering's one reader of declared types, against plan.md's acceptance criterion 1 — read before fixing phase 1 or forking phase 2
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [review, proposal-21, type-algebra, phase-1]
---

# Phase 1 review

```
REVIEW: phase 1 (structure), 72851af7..worktree-ta-p1
VERDICT: changes required (P1-1 to P1-3 before phase 2 forks; the rest is small)
```

What holds: every move of design 1.1 lands where the design puts it. `unions/` keeps only
today's constructor. dependency-cruiser enforces the ten sublayers with no per-file exception.
`sameType`, `sameMark`, the `Placeholder` kind and the `{ ...parameter }` twins are gone, and
`standingFor` with them. Every switch design 2.1 lists is a `Handlers` table. Raw construction
sites go through `nominalType`, `parameterType` and `tupleType`. `instantiationBy` reads through
one `substitutedBy` base. The seam's three members moved from `Fitting` to `TypeRules`. Test
edits are mechanical renames only. The `variable` kind is clean: `origin.standing` replaces the
`standing` side table, and `knownConstraints`, `qualifierOf` and `memberUnionOf` read through
`typeParameterOf` with unchanged verdicts.

What fails is lowering's declaration entrance. AC1 is met as written: no lowering file names the
five methods. The invariant AC1 exists for is not met: no raw declared type in lowering, and no
caller left to remember the strip. Phase 2 turns `concreteIn` into `withoutDifferences ∘ substitute`,
and three defects then become wrong layouts, wrong keys and PR3-1's bug. P1-1 and P1-2 below fix
them, and both are cheap now.

## QUALITY — must fix

### P1-1. The one-reader rule is a convention, and it already leaks

**Principle:** Contain complexity, and Local reasoning. The rule lives in a docs/reuse line,
not in a type, so no unit can be checked by reading it alone.

Declared types still reach lowering raw by three paths:

- **`partPairs`.** `lowering/functions/fits/parts.ts:70,83,117` types its checker as
  `Pick<Checker, 'fitOf' | 'fieldsOf' | 'variantsOf' | 'wellKnownType'>` and hands it to
  `partPairs` (`checker/types/fitting/part-pairs.ts:37,98`). `partPairs` calls `rules.fieldsOf`
  itself, and `changesLayout` recurses on the raw field types it returns.
- **`constantOf`.** `synthesized/boundary/starts.ts:109,209` read `checker.constantOf(…).type`
  and lay it out at `:213` (`code.constant(…, constant.type)`). Example: a startable lambda
  `const onCode: sendable fn(code: Int - 0) -> () = …` crosses with `Int - 0` in its signature.
- **`bodyOf`.** `starts.ts:91` reads `checker.bodyOf(declaration)?.result` uninstantiated, as a
  start's outcome.

Example of the cost: once phase 2 lands, in a struct `S { code: Int - 1 | String }` converted to
`{ code: Int | String }`, `changesLayout` relates `Int - 1 | String` to `Int | String`. Those
are two keys, so the fit is a union conversion, and lowering rebuilds a value whose layout is
identical. Phase 3b's rows exercise only some of these paths. The ones they miss crash later, in
the type table's `reference`, which has no difference case.

**Fix:** let the compiler enforce the rule.
- Type the checker that lowering's contexts carry (`Lowering`, `CodeContext`) as
  `Omit<Checker, 'fieldsOf' | 'variantsOf' | 'sharedValueOf' | 'parametersOf' | 'resultOf' | 'constantOf'>`.
- Give `declared-types.ts` the whole checker at lowering's composition root.
- `partPairs` already takes `PartRules`. Lowering passes it its own concrete readers.
- Add a concrete reader for a constant's type and a start's outcome.

Every bypass, including any phase 3b would add, then fails typecheck instead of failing at run
time. AC1's grep becomes a compile-time guarantee.

### P1-2. `noSubstitution` puns "as declared" onto the concrete readers

**Principle:** one representation per meaning, no punning (AGENTS). Also design 8: instance keys
keep their differences, and the strip runs after substitution.

Eight sites call `concreteParametersOf` or `concreteResultOf` with `noSubstitution`. None of them
wants a concrete type. Each wanted the raw read the AC forbade, so each re-spelled it:

| Meaning | Sites | What phase 2's strip does to it |
| --- | --- | --- |
| Identity: an extern's key, a host extern's persisted declared type | `entry-kinds.ts:178`, `tables/own-entries.ts:68`, `boundary/host-externs.ts:131,135` (`keyOf`, `declaredTypeOf`), `boundary/starts.ts:93` | `fn f(x: Int - 0)`'s key spells `Int`, so two externs differing only by a difference share one key, and a host extern changed from `-> Int - 0` to `-> Int` passes the deploy check unseen, against "keys keep their differences" |
| A question asked before substitution, then substituted | `synthesized/trait-objects.ts:69` (`declaredResult`, then `concrete(awaited?.value ?? declaredResult)`) | strip, then substitute. For a required `fn get(self) -> T - None` dispatched at `T = Int?`, the dispatch entry returns `Int?` and the witness returns `Int`. This is PR3-1's bug again |
| Nodes only, no types | `functions/built-entries.ts:63`, `calls/closed-calls.ts:66` (`leavesOut`) | nothing, but the name lies |

`hostCallOf` (`host-externs.ts:73–75`) shows the confusion inside one object literal: its
`parameters` and `result` use `noSubstitution`, and its `awaited` uses `substitutionOf(instance)`.

**Fix:** give declared-types.ts a second, explicitly named reader for what is not laid out. For
example, `writtenSignatureOf(declaration)`, documented as "identity and shape questions only,
never laid out".
- Keys and `declaredTypeOf` read through it.
- `dispatchEntry` asks `awaitedOf` of the written result, then calls
  `concreteIn(substitution, awaited?.value ?? written)`, so the substitution runs before the strip.
- Node-only reads take the nodes through it.

`concreteParametersOf` and `concreteResultOf` then always take a real substitution. AC1 should
name both readers.

### P1-3. Two tables rebuild a type of each kind from its parts, and they disagree

**Principle:** DRY.

`type/type-children.ts` `partsTaken` (behind `withTypeChildren`) and `parts/type-parts.ts`
`mappedPartsOf` (behind `mapParts`, the one substitution walks) encode the same fact: how a type
of each kind is rebuilt from its parts. `childrenOf` lists the parts in the same order. The
tables already differ:

- **`anonymous`.** `partsTaken` rewrites `field.declared.type` with the new child.
  `mappedPartsOf` keeps it, as `FieldMember.declared`'s doc requires ("before any substitution").
  `type-keys.ts:409` spells `declared.type` into a shape's spelled key. Substituting a shape
  inside a recursive type (`mapRecursive` → `withTypeChildren`) therefore gives a different
  spelled key from substituting the same shape outside one (`mapParts`).
- **`function`.** `partsTaken` guards the rebuilt pack's kind, and `mappedPartsOf` does not.

Phase 2 adds `meet` and `difference` to both tables, and every later kind would too.

**Fix:** keep one rebuild table, in `type/`. Write `mapParts` as the identity-keeping,
alias-keeping wrapper over `withTypeChildren(type, typeChildren(type).map(map))`. Decide
`declared` once. **Question:** is `partsTaken`'s rewrite load-bearing for recursive graphs? If it
is, the spelled-key split above is a bug of its own.

## QUALITY — filed as debt

1. `Variable`'s `site` is typed `object`, and `variableAt(key, site ?? key)` reuses the parameter
   as a site when a call has none. Both predate phase 1, and phase 1 carries them into the new
   origin. Design 2.1 gives `site` two jobs, deterministic order and messages, and an `object`
   can do neither. → `tracker.md` Q90, for phase 7.
2. "Map, but keep the very array when nothing changed" exists in four copies:
   - `declared-types.ts` `kept`;
   - `type-parts.ts:84,195`;
   - `alias-uses.ts:67`;
   - `mapParts`' `changed` flag.

   It needs one home in `foundation/structures/equality.ts`. → `tracker.md` Q91.

## CORRECTNESS

1. **A third declaration entrance that design 8 doesn't list:**
   `rules/computation/index.ts:283–297` (`#defaultValue`). It reads `checker.parametersOf` and
   `substitute`s earlier fields' types itself, while the body it runs is read through
   `checked.instantiated(substitution)` (`:304`). Design 8 says compile-time computation sees
   stripped types. Once phase 2 strips, this path won't: a default computed over a field
   `code: Int - 0` sees `Int - 0` in its scope and `Int` in its body. Phase 2's strip commit
   should route it through the instantiation it already builds.
2. **`calledParameters` changed meaning without a rename.** It now returns substituted types,
   where it returned declared ones (`closed-calls.ts:89`). Both callers were adjusted. This is
   correct; it is listed only because a phase claiming "no behaviour change" changed a contract.

## Nits

- The checker surface still lists `types/type/union-members.ts` (`.dependency-cruiser.mjs:223`),
  though nothing outside the checker imports it. Design 1.3 drops it from the surface. One line
  to delete. (Stable dependencies: keep the surface small.)
- `sameNormalForm`'s TSDoc still reads "Whether two types are the same type"
  (`identity/identity.ts:17`), and `pass-joins.ts:112` still names it `sameTypes`. The rename
  exists to make that distinction visible.
- `Rest.call` (`calls/emit-call.ts:180`) is set and never read now that `restParameters` no
  longer substitutes. Delete it (B.7).
- `DeclarationReader` is one six-member `Pick` that every reader takes, although
  `concreteFieldsOf` needs only `fieldsOf` and `typeRules` (Interface segregation). P1-1 makes
  the narrow `Pick`s matter.
- `concreteFieldsOf` and its siblings aren't memoized. Once phase 2's strip lands, each layout,
  struct construction and conversion re-strips every field. Memoize, keyed by the type
  (derive and memoize), in phase 2's strip commit.

## ARCHITECTURE DOC

Needs these updates:
- **Lowering's one reader.** Design 14's lowering bullet is missing: declared types are read only
  through `lowering/declared-types.ts`, which has one `concreteIn`. Commit 301e9936's message
  claims this, but only `docs/reuse/lowering-and-ir.md` says it. Phase 2 extends the bullet
  with the strip.
- **`type/` row.** "a declaration's identity (handle-declarations.ts)" sits two lines above the
  `identity/` sublayer and reads as type identity. Write "whether a nominal declaration's values
  are handles".

**Design doc (for its author):** design 2.1 puts `within` in the parameter origin. The code puts
it on `VariableType`, beside `TypeParameterType.within`, so it is substituted with the type. That
is the better home. Update 2.1, and record that `site` exists only in the parameter origin.

## Process note

AC1 checks a rule by grepping for five method names. The phase met it by renaming raw reads
(`noSubstitution`, P1-2) and by passing the methods through a `Pick` to a checker helper
(`partPairs`, P1-1). A criterion stated as a name search gets compliance by renaming. Stated as
a type (P1-1), it gets the invariant itself.
