# Brief

Repo checkout (read only): /Users/arash/Projects/istalang/.claude/worktrees/ta-research (TypeScript compiler for a language, Istalang). The checker's type model is `Type` (src/compiler/checker/types/type/). Recent work added type kinds and states that code consuming types must handle: `meet` (A & B), `difference` (A - P), `any` (trait-object types, `any(X & Y)`), type parameters whose layout is decided per instantiation ("undecided" / `layoutDecided` / the `undecided` fit kind), "not yet" answers (`NotYet`, `holdsNow`, `budgetHolds`, `budgetHolding`, `rulesOut`), plus unions.

Goal: evidence on what it costs a piece of code to CONSUME a Type today. Return evidence, not recommendations.

1. Find every production file (exclude *.test.ts, *.test-kit.ts) OUTSIDE src/compiler/checker/types/algebra/ that dispatches on a Type's kind (`switch (t.kind)`, `kind === '…'`, Handlers tables keyed by kind, `satisfies Record<…Kind…>`). Use rg. For each file give: path, function name(s), which kinds it names explicitly, what it does for meet / difference / any / union / type parameter (explicit branch, delegates to a helper — name it, falls into a default — quote the default), and in one short phrase WHAT QUESTION it is asking of the type (e.g. "what fields does a value have", "how is it laid out", "what members can be called", "does it hold a value", "iterate its parts", "print it", "is it sendable/disposable").
2. Group the files by that question. For each group: count of sites, which helpers they already share, and quote 2–3 short snippets that show the same handling repeated at different sites (or say "none").
3. List sites that must remember to call a normalizer before switching (e.g. reduce, concreteIn, outerLayoutOf, guaranteedTypesOf, instantiated…, settled…) — quote where one is called and where a sibling site with the same question does not.
4. List sites that handle `NotYet`/budget answers outside src/compiler/checker/types/type/answers.ts and how (quote).
Be thorough (rg across src/compiler, src/definition, src/editor, src/codegen). Report paths with line numbers. Keep it under 250 lines; explicitly say "not found" where a criterion has no hits.

---

(Sent to the scout mid-run.) Why this research exists: the branch added meet, difference, any(…), per-instance ("undecided") layout and not-yet/budget answers to the type model; code outside the engine that consumes a Type has to know all of these. The human asks whether that complexity can be encapsulated in a layer on top (per-question views, each answering for every kind) so a new consumer never switches on these kinds or sees not-yet. Also report: (a) sites that get a kind wrong or disagree with a sibling (likely bugs); (b) sites that legitimately need the raw kind; (c) where hiding a kind would lose precision or soundness; (d) the questions a layer needs, ranked by how many sites ask them.


# Report

I found 219 production files outside `algebra/` that compare a checker `Type`'s kind against a literal. Only 28 of them name `meet` or `difference`. Everywhere else those two kinds, and the per-instantiation ("undecided") layout, are handled by a default branch or by a shared helper. All paths below are under `/Users/arash/Projects/istalang/.claude/worktrees/ta-research/src/`, with `compiler/checker/` shortened to `checker/`.

**How the count was made:** `rg` for `kind ===`/`!==` and `case '…':` on the 19 kinds the `Type` union has (`types/type/index.ts:442-461`), kept only files that import the type model. 23 of the 219 only guard `'error'`. About 90 name meet, difference, any, union or parameter. Some files are counted wrongly because entity or conversion kinds share names with type kinds (`'function'`, `'variable'`, `'any'`, `'literal'`). There are 14 kind-keyed `Handlers<…, Type, …>` tables, listed in section 1A. Nothing uses `satisfies Record<…Kind…>` on `Type`: not found.

## 1. Catalogue of sites that handle meet, difference, any, union or parameter

**A. Tables keyed by kind.** These must list every kind, so each new kind is a compile error until it gets an entry.
| Site | Question | meet / difference / any / union / parameter |
|---|---|---|
| `types/type/type-children.ts:32 childrenOf`, `:92 partsTaken` | iterate its parts | meet→`type.parts`; difference→`[of, minus]`; any→its constraints' arguments; union→members; parameter→`within` |
| `types/properties/value-walk.ts:168 partsByKind` (+ `:277` `fold.meet` hook) | what a value holds | meet and difference→`guaranteedTypesOf`; any→none; union→members; parameter→none |
| `types/traits/known-constraints.ts:66,110` | what constraints it meets | meet and difference→`guaranteedConstraints` / `guaranteedStructConstraints` (`:78-79`, `:131-132`); any→its constraints (struct table: none); union→`meetsNothing`; parameter→its declaration's constraints |
| `types/traits/disposable.ts:31` | is it disposable | meet and difference→`disposableThroughGuarantees` (`:41-42`); any→`requiresDispose`; union→`neverDisposable`; parameter→`requiresDispose` |
| `types/traits/sendability.ts:149` (+ fold `meet:` at `:108`) | is it sendable | meet and difference→`alwaysSendable`, with comment "A meet's and a difference's values are their sides'"; any and parameter→`unlessDisposable(constrainedSendability)`; union→`alwaysSendable` |
| `types/text/type-text.ts:129 textsOf` | print it | an explicit printer for every kind (`:143-149`) |
| `types/identity/type-keys.ts:213 structureKeys`, `:372 spelledKindKeys` | identity key | every kind explicit, e.g. `` meet: `meet{${…sort().join('&')}}` `` at `:235` |
| `resolution/type-matches/type-match-patterns.ts:195 partsMatches` | does a type-`match` pattern match it | any explicit; meet, difference, union and parameter→`matchesItself` (`:221-224`) |
| `rules/boundary/json-forms.ts:177` | its JSON form | meet→the form of the first part that has one (`:191`); difference→a `difference` form; any and union→none or literals; parameter→`formless` |
| `lowering/tables/type-table/index.ts:146` | runtime type reference | meet, difference and parameter→`unreachableInLowering` (`:158,167-168`, with comment "lowering's types are stripped of differences"); any and union→named entries |
| `lowering/tables/extern-keys.ts:167` | persisted extern key | every kind explicit; meet and difference are mirrored into `definition/extern-key.ts:175 keyTypeText` |

**B. Hand-written switches and `if` chains that name a new kind.**
| Site | Question | What it does |
|---|---|---|
| `types/type/value-guarantees.ts:18 guaranteedTypesOf` | what is a value of it also a value of | meet→parts; difference→`[of]`; `default: return [type]` |
| `types/type/computed-types.ts:176 outerLayoutOf` | how is it laid out (outer level) | unfolds a recursive type, then removes differences |
| `types/fitting/as-is.ts:67 layoutDecided` | is its layout decided | `if (type.kind === 'difference' \|\| type.kind === 'meet' \|\| isComputed(type)) return false` |
| `types/fitting/fit/index.ts:238 undecidedFit`, `:249 leftSideFit`, `:331 convertedInto`, `:353,414,429` any | does it fit | meet goes through `undecidedFit`; difference is handled on both the found and the expected side; any explicit; union explicit |
| `types/parts/type-parts.ts:225 rebuiltBy`, `:161 meetsIn`, `:176 awaitsInstantiation` | rebuild it from its parts | union, meet, difference and recursive explicit; `default: isComputed ? reducedComputed : undefined` |
| `types/parts/type-parts.ts:94 unaliased` | strip the alias | union explicit; meet and difference fall into `default: return mapParts(bare, unaliased)` |
| `types/parts/widening.ts:81 widenedChildren` | widen literals | `case 'union': case 'meet':` maps the children; difference widens only `of`; `default: return type` |
| `types/properties/finiteness.ts:45 holdsByValue` | does it hold its parts by value | meet and difference→`true`; `default: return false` (union and any) |
| `types/properties/value-kinds.ts:255 holdsNoKind` | does it hold no kind | parameter→true; meet and difference fall into `default: return false` |
| `types/variance/usage-walk.ts:43` | variance of each use | parameter, any and union explicit; `default: // A computed type, a meet (§8.1) or a difference: invariant.` |
| `types/traits/struct-keys.ts:214 fieldTypeOf` (+ `:248 meetFieldType`) | type of field K | meet explicit; difference has **no branch**; union of keys explicit |
| `types/traits/struct-keys.ts:73 keysOf` | keys of a struct | **neither** meet nor difference; anything that is not a struct, mapped or opaque gets `errorType` |
| `types/traits/known-fields.ts:33 fieldOf`, `:85 storedFieldOf` | what fields does a value have | calls `outerLayoutOf` first; meet through `guaranteedTypesOf` |
| `types/traits/known-requirements.ts:29 requirementsOn` | what members can be called | meet gets its own origin, `{ kind: 'members', … traitAsAny }`; any and parameter explicit |
| `resolution/choosing/candidates.ts:390 requirementHoldersIn`, `:431` | what members can be called | collects parameters, `anyTypesIn`, `computedTypesIn` and `meetsIn`; difference is not a holder |
| `resolution/calls/places.ts:198 holdsFieldByTrait`, `:216 readOnlyPart` | can it be written through | loops `while (laidOut.kind === 'difference')`, then `if (laidOut.kind !== 'meet') return undefined` |
| `surface/checked-field.ts:86 namedFieldRead` | how is a field read | `outerLayoutOf`, then `isOpaque(laidOut) \|\| laidOut.kind === 'meet'` means a read by name |
| `types/written/pattern-types.ts:234 coverJudged`, `:103,320,428` | what does a pattern cover | filters out meets to get `undecided`; handles `budgetAnswer` itself |
| `constructs/patterns/walk/selections.ts:74-87` | pattern selection on any or union | `outerLayoutOf(own).kind === 'any'`, then **raw** `own.kind === 'union'` |
| `constructs/patterns/exhaustiveness/outside-values.ts:61`, `remaining.ts:45` | values left over | difference explicit through `outerLayoutOf(value.of)`; union through `membersOf` |
| `types/parts/literal-types.ts:33` | literal base | difference explicit |
| `types/parts/substitution.ts:66,72` | substitute parameters | parameter, variable and any explicit; everything else through `mapChildren` |
| `wiring/program/program-type-rules.ts:206 memberUnionOf` | is it one member of a union | `default: return undefined` (comment: "a meet or a difference over one … is [not] one member") |
| `rules/parametricity/opaque-types.ts:49 namesOpaquely` | does layout ignore the parameter | `default: return false`; the banner says "never inside a union, an any, … a meet or a difference" |
| `types/inference/equal.ts:113 equalParts`, `relate.ts:237 relatedByParts` | equal, or related with variables | union and any explicit; meet and difference fall into `default: answerFor(sameNormalForm(…))` / `fitsByParts` |
| `rules/lifetimes/dispatch.ts:146,157`, `composition.ts:93`, `analysis/calls.ts:73`, `surface/witness-closing.ts:160` | conversions into an `any` | any explicit; the `undecided` conversion is explicit at `dispatch.ts:157` |
| `rules/computation/forms.ts:116`, `lowering/functions/fits/index.ts:126` | turn a fit into a value or code | `case 'undecided': return unreachable(…)` |
| `resolution/conformance/trait-objects.ts:78-153` | does the type meet the any's constraints | any and union explicit |
| `lowering/values/members/{index,holdings,tests}.ts`, `values/optionals.ts:68`, `synthesized/trait-objects.ts:215,240`, `calls/closed-calls.ts:171`, `values/into-any.ts:20`, `flow/parts.ts:59` | runtime representation of union or any | any and union explicit; their input already went through `concreteIn` (no differences) |
| `editor/…/completion/places/patterns/pattern.ts:185-188` | completion for a downcast | **raw** `type.kind === 'union'` / `type.kind === 'any'` |

**C. All other files (about 130 of the 219).** These name only concrete kinds (nominal, tuple, function, literal, primitive, error, variable). By area: constructs/expressions 18, constructs/patterns 17, inference 10, fitting 9, lifetimes 8, editor 8, conformance 7, lowering 31. Typical form: `if (type.kind === 'nominal') … else undefined`. Meet, difference and any end up in that `undefined`/`false` branch without comment.

## 2. Groups by question
| Question | Files | Helpers they share | Same handling repeated |
|---|---|---|---|
| Iterate its parts or holdings | about 12 (type-children, value-walk, type-parts, usage-walk, finiteness, value-kinds, opaque-types, variance, substitution, widening, recursive-terms, kind-settling) | `typeChildren`, `partsOf`/`foldValue`, `mapChildren` | `type-parts.ts:232` `case 'difference': return differenceOf(map(type.of), map(type.minus), rules);` and `widening.ts:85` `return differenceOf(… widen(type.of), type.minus, rules);`. `finiteness.ts:49-50` and `value-kinds.ts:255` each hand-list meet and difference. |
| What it meets, or is it disposable or sendable | 7 (known-constraints ×2 tables, disposable, sendability, value-guarantees, known-requirements, `data-kinds.ts`) | `guaranteedTypesOf` | The same pair appears in 5 tables: `known-constraints.ts:78-79` `meet: … guaranteedConstraints…, difference: … guaranteedConstraints…`, `:131-132`, `disposable.ts:41-42`, `value-walk.ts:173-174`, `sendability.ts:166-167` |
| What fields a value has, the type of field K, its keys | about 12 (known-fields, checked-field, struct-keys, places, lookup/members, field-passes, struct-fields, structs, struct-comprehensions, indexing, key-types, program-type-rules, editor literal-field and matched-type) | `outerLayoutOf`, `guaranteedTypesOf`, `storedFieldOf`, `fieldOf`, `typeRules.keysOf`/`fieldType` | `known-fields.ts:92-93` `guaranteedTypesOf(type).some((part) => { const laidOut = outerLayoutOf(part);` and `struct-keys.ts:250-251` `guaranteedTypesOf(of).map((part) => fieldTypeOf(checker, outerLayoutOf(part), key))`. The algebra has the same idiom at `layout.ts:53-57`. |
| How it is laid out, is that decided, does it fit | about 22 (fitting 9, inference 10, as-is, forms, lowering fits, dispatch) | `layoutDecided`, `withoutDifferences`, `outerLayoutOf`, `unfolded`, `concreteIn` | `as-is.ts:71` and `fit/index.ts:239,250` both apply the `layoutDecided` rule. `forms.ts:116` and `lowering/functions/fits/index.ts:126` contain the same `case 'undecided': return unreachable('… reads an instance, which fits its own types (`fitsAt`).')`. |
| What members can be called | about 6 (candidates, known-requirements, lookup/members, key-denotations, denotations ×2) | `knownConstraints`, `meetsIn`, `anyTypesIn`, `computedTypesIn` | none found |
| Pattern coverage and narrowing | about 25 (constructs/patterns 17, pattern-types, pattern-forms, type-matches ×2, editor ×2) | `coverJudged`, `outerLayoutOf`, `membersOf`, `constructorsOf` | `selections.ts:74` `outerLayoutOf(own)` and `walk/parts.ts:52` `type: outerLayoutOf(part.type)` |
| Conversions into an any (trait objects) | about 15 (checker trait-objects, lifetimes ×4, witness-closing, reported-fits, postponed, lowering ×7) | `traitObjects.holds`, `anyMembers`, `isBelow` | `holdings.ts:58` `holder.kind === 'any' && traitObjects.holds(member, holder)` and `members/index.ts:241` `each.kind === 'any' && context.checker.traitObjects.holds(each, member)` |
| May it hold none | 4 (unwrapped, lowering optionals, lowering flow/operations, outside-values) | `mayBeNone`, `optionalInner` | see 4: `holdsNow` at one site, `!isNo` at another |
| Print it | 2 (type-text, `definition/extern-key.ts`) | none (on purpose: "keep them apart") | `type-text.ts:90` and `extern-key.ts:213-216` both parenthesise operands of union, meet, difference and function |
| Identity or keys | 4 (type-keys, identity, extern-keys, recursive-types) | `typeKeys` | — |
| Boundary codecs | 5 (json-forms, encoder, decoder, starts, codecs) | the JSON `difference` form | — |
| Writes through it | 2 (places, checked-field) | `storedFieldOf` (`'named'` or `'part'`) | — |

A repeat inside lowering: `lowering/values/members/holdings.ts:46 laidOutAs` is `return type.kind === 'recursive' ? unfoldRecursive(type) : type;`, which is exactly `unfolded` at `types/type/computed-types.ts:167`. It is used in 5 files.

## 3. Sites that must call a normaliser first
- **`outerLayoutOf`** is called at `known-fields.ts:33,93`, `checked-field.ts:86`, `struct-keys.ts:251`, `places.ts:230`, `selections.ts:74,222`, `walk/parts.ts:52`, `pattern-forms.ts:148`, `pattern-types.ts:454`, `outside-values.ts:62`, `conformance.ts:252`, `literals/tuples.ts:67`. Sibling sites asking the same question that do not call it:
  - `wiring/program/program-type-rules.ts:181,183` pass only `unfolded(of)` into `fieldTypeOf`/`keysOf`. Neither handles a difference, and `keysOf` does not handle a meet either (`struct-keys.ts:94` `const models = isOpaque(of) ? … : []` then `return errorType`). Compare `fieldOf` (known-fields:33), which applies `outerLayoutOf` first.
  - `editor/…/patterns/pattern.ts:188` checks `type.kind === 'any'` on the raw type. Its checker sibling `selections.ts:74` checks `outerLayoutOf(own).kind === 'any'`. The type-model doc names `any(Stringable) - Int` as a real difference.
  - `rules/flow/build/parts.ts:143` `return within && tupleElements(within)?.[step];` does no unfolding and no difference stripping. Compare `pattern-forms.ts:148` `tupleElements(outerLayoutOf(tuple))` and lowering's `flow/parts.ts:191` `tupleElements(unfolded(value.type))`.
  - `lookup/members.ts:88` `tupleElements(type)` and `:102` `checker.fieldsOf(type)`, where `layout/index.ts:126` returns `undefined` for a meet or difference. Result: a value of `(Int, Int) - (0, 0)`, or the struct part of `{a: Int?} & T`, lists no elements or fields to editor completion (`completion/places/member.ts:208`). The checker itself still reads `x.0` and `x.a`.
- **`guaranteedTypesOf`** is called at known-fields:92, struct-keys:250, value-walk:173-174, disposable:25, known-constraints:100,152. `lookup/members.ts:87` gets its field *names* from `knownConstraints`/`structConstraintsOn` (which do use it) but never from the parts' own struct fields.
- **`concreteIn` / `withoutDifferences`** run on every lowering input: `declared-types.ts:145`, `flow/variables.ts:70`, `synthesized/trait-objects.ts:66`, `functions/frames.ts:68,151`, `boundary/starts.ts:166`. They also appear in the checker at `as-is.ts:88-89` and `facts/instantiation.ts:129`. No lowering file calls `outerLayoutOf`.
- **`layoutDecided`** is called only in `as-is.ts` and `fit/index.ts`. Downstream consumers instead depend on the `undecided` conversion being `unreachable` (`forms.ts:116`, `lowering/functions/fits/index.ts:126`).
- Names from your brief that don't exist in production code: `reduce`, `settled…`, `instantiated…`. `reducedType` and `settledType` have 0 callers. `instantiated` exists only as a lifetimes helper (`rules/lifetimes/composition.ts:28`).

## 4. "Not yet" and budget answers outside `answers.ts`
22 files, excluding the algebra.
- **`holdsNow`:** `fit/index.ts:239,335,429`, `as-is.ts:37,49`, `unwrapped.ts:30`, `exhaustiveness/remaining.ts:50,55`.
- **`rulesOut`:** `inference/equal.ts:91,147,153`, `inference/system/index.ts:398`, `inference/system/rules.ts:63,69`.
- **`budgetHolding(...)`:** `choosing/choice.ts:199`, `body/conflicting-uses.ts:65`, `body/reported-fits.ts:45` (defined at `type/type-rules.ts:128`).
- **Compares the constant directly:**
  - `type-matches.ts:310` `if (each === budgetAnswer) return unreducedUse(…, 'budget')`, then `:313` `if (each.kind === 'notYet') return this.#useOf(…)`, and `:350`.
  - `pattern-types.ts:242` `if (empty === budgetAnswer || whole === budgetAnswer) return { kind: 'budget' }`, which turns into a diagnostic at `selections.ts:111`.
- **Returns `pendingAnswer`:** `type-match-patterns.ts:163,277,312,333,366,378`, `equal.ts:73,107`, `relate.ts:90,233,245,321`, `trait-objects.ts:142`.
- **Collapses with `isYes` (not yet counts as no):** `outside-values.ts:105,113`, `equality.ts:94,99`, `trait-objects.ts:119,131`, `never-traits.ts:57`, `union-traits.ts:187`, `declared-witness.ts:175`, `type-match-patterns.ts:142`, `type-matches.ts:353`.
- **Collapses with `isNo` (not yet counts as yes):** `lowering/flow/operations.ts:139` `!isNo(mayBeNone(…))`, `type-match-patterns.ts:117`.

## (a) Inconsistencies and likely bugs (unconfirmed: from reading the code, no tests run)
1. **Keys and field types of a difference.** `keysOf` (`struct-keys.ts:73-101`) and `fieldTypeOf` (`:210`) have no difference branch, and `program-type-rules.ts:181-183` only unfolds. `fieldOf` (`known-fields.ts:33`) does apply `outerLayoutOf`. The same goes for `keysOf` on a meet. Callers that test `keysOf(…).kind !== 'error'` (`struct-fields.ts:37`, `structs.ts:185`) would treat such a value as having no keys. **Likely bug.**
2. **Editor downcast completion** (`pattern.ts:188`, raw kind) differs from the checker (`selections.ts:74`, `outerLayoutOf`). **Likely bug** for a difference over an `any`.
3. **`lookup.membersOf().fields`** (`members.ts:87-103`) leaves out tuple elements of a difference and fields of a meet's struct part. The checker reads both (`places.ts:229`, `known-fields.ts:92`). This is a completion gap.
4. **The checker's flow builder** (`rules/flow/build/parts.ts:143`) neither unfolds nor strips differences. The other sites handle both. Possible bug.
5. **Inference never names meet or difference** (`equal.ts`, `relate.ts`). A meet or difference that holds an unresolved variable falls into `sameNormalForm` or `fitsByParts`, which answers a definite *no*. A computed type in the same position answers `pendingAnswer` (`relate.ts:242-246`, `equal.ts:105-107`). Possible gap, since `MeetType` is documented as built around variables (`index.ts:420-422`).
6. **Two budget policies for "may hold none":** `unwrapped.ts:30` uses `holdsNow` (budget means no) while `lowering/flow/operations.ts:139` uses `!isNo` (budget means yes). Similarly `outside-values.ts` uses `isYes` while its sibling `remaining.ts` uses `holdsNow(…, rules)`. Those last two are equivalent with plain `typeRules`, but they are written differently.
7. **Duplicate normaliser:** `laidOutAs` (`lowering/values/members/holdings.ts:46`) duplicates `unfolded`.

## (b) Sites that need the raw kind
- Printing: `type-text.ts`; and `definition/extern-key.ts`, which deliberately keeps its own copy.
- Identity and keys: `type-keys.ts`, `identity.ts`, `lowering/tables/extern-keys.ts`.
- Structural rebuild and substitution: `type-children.ts`, `type-parts.ts` (`rebuiltBy`, `unaliased`), `substitution.ts`, `widening.ts`, `recursive-types.ts`.
- Codecs: `json-forms.ts` (difference form), `boundary/encoder.ts:76` and `decoder.ts:87`, which switch on that form.
- Representation: `lowering/tables/type-table/index.ts:146`.
- Variance: `usage-walk.ts`, where meet and difference are invariant.
- Pattern matching on type-`match` forms: `type-match-patterns.ts:195`.
- The algebra and `answers.ts` themselves.

## (c) Where hiding a kind would lose precision or soundness
- **Writes through a meet or difference:** `places.ts:216-245` makes a field read-only through a meet unless a struct constraint names it, and an element read-only through a difference whose `minus` holds a tuple. `storedFieldOf` returns `'named'` or `'part'` (`known-fields.ts:85`). A "fields" view has to carry writability.
- **Layout:** `undecidedFit` against `leftSideFit` (`fit/index.ts:238-252`). A decided difference fits as its left side; an undecided one only fits where it is below the expected type. Lowering never sees `undecided`.
- **Callable members:** a meet's requirement origin is `'members'` (it converts through `traitAsAny`), not `'constraint'` (`known-requirements.ts:41-46`).
- **Pattern coverage:** `coverJudged` gives one of four verdicts (none, met, undecided, budget). An undecided verdict becomes a runtime type test (`selections.ts:135`) or a refusal when the pattern takes the value apart.
- **JSON form:** a meet takes the form of its first part that has one, but a difference keeps a `difference` form so the decoder can check `minus` (`json-forms.ts:191-195`).
- **Exhaustiveness:** splits a difference into the part taken plus whatever is outside the left side (`outside-values.ts:61-64`).

## (d) Questions a layer would need, ranked by number of files asking
1. Pattern coverage or narrowing: about 25.
2. Fit, relate or layout decided: about 22.
3. Conversions into an any: about 15.
4. Iterate parts or holdings: about 12.
5. Fields, field type or keys (with writability): about 12.
6. Constraints met, disposable, sendable: about 7.
7. Callable members or requirements: about 6.
8. Boundary codec form: about 5.
9. May hold none: about 4.
10. Identity: about 4.
11. Print: about 2.
12. Write-through rules: about 2.

Questions 6 and 9 already have a single shared rule in `guaranteedTypesOf`. Question 5 has the most sibling disagreement (items a1 to a3).