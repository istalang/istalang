---
description: raw research — every per-type property the checker computes (sendability, disposability, marks, equatability, encodability, conformance, kinds), how each composes and where; read when designing or reviewing the type-algebra proposal
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, research]
---

# Per-type properties in the checker: inventory

Scope: properties of one type (or one type parameter / declaration), not relations between two types. Paths are under `src/compiler/checker/` unless absolute. "Flag" lines mark duplicated logic (DUP), two answers to one question (TWO), punning (PUN), or one property computed differently in two places (DIFF).

## 0. Index

| Property | Entry point | Memoized? (key) | Open parameter answer |
|---|---|---|---|
| Sendable / Inert (sendability level) | `types/traits/sendability.ts` `isSendable`, `isInert`, `isCapturableBy`, `capturedSend`, `ownSendability` (private) | No direct cache. Cached only when asked as a trait goal: `rootGoals` entries `root trait goals` (`spelledKey` of type + constraint, prefixed `host ` when `toHost`) | Decided by declared bounds only; no bound gives `plain` (not sendable). No "undecided". |
| Relevance (may reach a disposable) | `sendability.ts` `relevanceOf`, `ownRelevance`; `reachesDisposable` (`wiring/program/program-checker.ts:235`) | Yes: entry `lifetime relevance` (`typeKey`) in `rules/lifetimes/facts.ts` | Tri-state `'no' \| 'depends' \| 'yes'`. Only property with an explicit "undecided". |
| Disposable | `types/traits/disposable.ts` `isDisposable`; `rules/disposal/disposal.ts` `disposalOf`, `disposeKindsOf`, `disposeCandidates` | Yes for nominal: entries `dispose candidates`, `disposals`, `dispose kinds` (`spelledKey` of unaliased type) | By bounds: a `dispose` among required functions of the constraint's trait, matched by name. Unbounded: false. |
| Must-use | `rules/disposal/must-use.ts` `mustUseAs` | No | Unbounded parameter: not must-use (via `isDisposable`) |
| Handle identity / confined | `types/properties/handles.ts` `identityOf`, `isConfined`, `staysInProcess`, `isHandleType` | Not needed (reads a declaration) | n/a (nominal only) |
| Data kind of a type (`live`/`ista`/none) | `types/properties/value-kinds.ts` `heldKindsOf` via `checker.valueKindsOf`; `types/traits/data-kind.ts` `boundKindsOf`, `mayBeOfKind`, `lackedKind` | Yes: entries `declared kinds` (entity), `composed kinds`, `walked kinds` (both `typeKey`) | Parameter: `[]` (passes through). Associated type: its bounds' marks. Unreduced `match`: union of its cases. |
| Mark of a function | `types/type/function-kinds.ts` `functionKindOf`, `kindOfFunction`; `checker.kindOf` | Yes: entry `function kinds` (declaration) | Mark variable (parameter or bounded associated type) is its own value |
| Mark parameter / sendability parameter | `types/properties/qualifiers.ts` `qualifierParameterOf` | Yes: entry `qualifier parameters` (TypeParameter, via `standingFor`) | n/a (is the parameter) |
| Equatable (`==`) / map key | Not found as a property. `==` built in for every type; `comparable()` in `types/unions/equality.ts` is a pair relation | n/a | n/a |
| JSON form / Encodable / Decodable | `rules/boundary/json-forms.ts` `JsonForms` (`#form`, `derivedOf`, `partsOf`) | Yes: entry `json forms` (`spelledKey`, unaliased); recursion guard `TypeCycle` per direction | Parameter, associated, field, computed: `{kind:'none', reason: undefined}` so only a declared witness (a bound) can meet it |
| Host crossing | `rules/boundary/host-boundary.ts` `crossesToHost`, `checkHostBoundary` | via root goals (key has `host `) | by bounds |
| Trait conformance (witness) | `resolution/conformance/conformance.ts` `conform`, `meets`, `witnessesFor` | Yes: `root trait goals`, `root struct goals`; inside a search `SearchGoals` (`meetingKey`) | Via the parameter's own constraints as candidates (`requirementsOn`), plus `constraintsImply` for the three derived traits |
| Implication between constraints | `types/traits/constraint-implication.ts` | No | n/a |
| Struct constraint | `resolution/conformance/shortfalls.ts` `structShortfall`, `opaqueShortfall`, `knownShortfall` | `root struct goals` | "isn't known to be" entailment over known fields |
| Member bound (`in`) | `types/fitting/member-arguments.ts` `isOneMember`, `standsForMember`; `types/traits/member-bounds.ts` | `memberUnionOf` entry on the parameter | A member parameter is accepted as an argument if its own union's members all are members |
| Object safety | `types/traits/object-safety.ts` `objectUnsafety` | No | per trait |
| Parametricity (opaque parameters) | `rules/parametricity/opaque-parameters.ts`, `opaque-types.ts`, `flow-uses.ts` | Yes: entry per function declaration; cycle stand-in = "every parameter concrete" | Conservative: concrete wherever a type could tell |
| Finiteness (no value holds itself) | `types/properties/finiteness.ts` `holdsItself` | No | `parameter`/`computed` end the chain (finite) |
| Variance per parameter | `types/variance/variance.ts`, `lattice.ts`, `usage-walk.ts`; `Fitting.varianceOf` | Yes: entry `variances` (declaration), SCC fixpoint | Computed types force invariant |
| Handle reach (lifetimes) | `rules/lifetimes/type-reach.ts` `handleReachOf` | Yes: entries `lifetime handles`, `lifetime known handles` (`typeKey`) | Explicit policy arg `Unknown = 'anything' \| 'nothing'` |
| Expansion (endless instantiations) | `rules/expansion/*` | entries `expansions` | n/a (declaration graph) |

Type forms the properties switch over (`types/type/index.ts`, `computed-types.ts`): `primitive, literal, union, nominal, tuple, anonymous, function, parameter, any, error` plus computed `associated, field, keys, mapped, match` and `recursive`. `isOpaque(t)` = `parameter` or computed (`computed-types.ts:125`); `any` is not opaque. Exhaustive `unhandled: never = type` switches over `Type` exist in 9 places (`type-text, disposable, held, finiteness, type-parts, type-children, computed-reduction, type-keys, json-forms`), plus non-exhaustive ones with `default:`.

## 1. Sendability and Inert (spec 7.4, 8.4, 6.4)

Where: `types/traits/sendability.ts`. One level per part: a `Sendability` member (`sendable < inert < plain`, `types/type/mark-orders.ts` `sendabilityOrder`) or a variable. `isSendable = isCapturableBy(type, sendableSend)`, `isInert = isCapturableBy(type, inertSend)`, and `isCapturableBy` = `heldType(checker, type, part => !isAtMostItself(part, send)) === undefined`.

`ownSendability(part)` (private, line ~100), the one place a part's level is decided:
- `isDisposable(part)` -> `plain`
- `function` -> `part.send`
- `parameter | associated | field | match | any` -> `impliedSendability(checker, knownConstraints(checker, part))` (`constraint-implication.ts`): `sendable` if a bound is one of `Sendable, Encodable, Decodable`; `inert` if `Inert`; else `plain`
- `nominal` -> `isConfined(declaration) ? inert : sendable`
- everything else (`primitive, literal, union, tuple, anonymous, keys, mapped, recursive, error`) -> `sendable`

Composition (via `walkHeld` in `types/properties/held.ts`, `TypeCycle` guard keyed by `typeKey`):
- union, tuple, anonymous struct: members/elements are held parts, so the join is "all parts at most the level".
- struct/enum: fields/variant fields from `checker.fieldsOf`/`variantsOf`, instantiated.
- shared struct: its value's fields (`sharedValueOf`).
- extern type: `externHeldOf` (`rules/lifetimes/externs.ts`): `@Holds` list, else type arguments.
- mapped: named field types + value type.
- function: its held parts are `[]`; its own level is its `send`, and `capturedSend` (`sendability.ts`, used once at `constructs/closures/nested-types.ts:128`) joins captures' levels via `sendabilityOrder.join`.
- recursive: unfolded; reaching the same key on the active path counts as satisfied (coinductive, `TypeCycle.enter(part, false, ...)`).
- `any`: its own constraints only; the value inside is not walked (`heldPartsOf` gives `[]`).
- type parameter / associated / field / match: `[]` held parts; level from bounds.

Memoization: none for the walk itself. `isSendable`/`isInert` have 2 and 1 non-test call sites (`resolution/conformance/derived-traits.ts:47,52`, `rules/boundary/host-boundary.ts:45`); `isCapturableBy` is also called uncached at `resolution/applying/captured-sends.ts:39`. Through conformance the answer is memoized per `(spelledKey, constraint)` in `root trait goals`, but `host-boundary.ts:45` and `captured-sends.ts:39` bypass that.

Open parameter: `T` with no bound is `plain`: not sendable, not inert, and no "depends". `T is Encodable` gives `sendable` (implication list `sendableTraits` hard-coded in `constraint-implication.ts`: `[sendable, encodable, decodable]`). A function type whose `send` is a variable passes `below` only if the other side is the same variable or `plain`/`sendable`-bottom (`sendabilityOrder.below`). A sendability variable joined with `inert` becomes `plain` (join convention differs from `markOrder.join`, see section 5).

Flags:
- TWO: `isInert(t)` and `relevanceOf(t) === 'no'` are the same question (both read `ownSendability <= inert`; `ownRelevance` is `isAtMostItself(part, inertSend) ? 'no' : opaque && !disposable ? 'depends' : 'yes'`). `reachesDisposable` = `relevanceOf !== 'no'`. Two entry points, two caches (goal cache vs `lifetime relevance`), with `relevance` having an extra `depends` value that `isInert` collapses to false.
- PUN: the `inert` level means "reaches no disposable" for a type but is also assigned to every confined non-disposable handle (`ownSendability` nominal branch), where it means "stays in its instance". The handle's contents are still walked, so it works, but the level name carries two meanings.
- DIFF: `isDisposable` returns false for `union`, `match`, `recursive`, but `ownSendability` of `match` goes through `knownConstraints` which returns `[]` for `match` (`known-constraints.ts:knownConstraints` has no `match` case), so an unreduced `match` is `plain`. `ownRelevance(match)` is `depends` (opaque). `valueKindsOf(match)` is the union of its cases' kinds. Three different treatments of "unreduced type match" across sendability, relevance, kinds.
- The doc says `Sendable` is "derived, never declared", yet the user-facing constraint `T is Sendable` is checked through the general conformance engine (`derived-traits.ts` table), which calls back into `isSendable`; there is no separate user-level check.

## 2. Disposability, must-use, drop, lifetimes (spec 16)

Disposable (`types/traits/disposable.ts`): `nominal` -> `checker.disposalOf(type).kind !== 'none'`; `parameter|associated|field|any` -> `knownConstraints(...).some(trait => requiredFunctions(trait).some(name === 'dispose'))`; all others false (`union`, `match`, `recursive`, `anonymous`, `tuple`, `function` ...). A disposable is "a type some `dispose` takes as `self`", found by `rules/disposal/disposal.ts` `disposeCandidates` (ADL lookup via `callCandidates`), kept per unaliased `spelledKey` in `programDisposals` (`wiring/program/program-disposals.ts`). Only confined handles (`isOwnedHandle`) or std types whose module declares an extern `dispose` can be disposable.

Flags:
- TWO: disposability of a nominal type is `disposalOf(type)` (a function search) whereas `type meets Disposable` is witness search in conformance. They should agree; neither is derived from the other. For bounded parameters the check is by trait member name (`dispose`), not by `sameConstraint` with the well-known `Disposable` (so any user trait with a `dispose` member counts).
- PUN: `isDisposable(union)` is false even when every member is disposable, but a union of disposables is "held" via walk so `mustUseAs` and relevance still see it. `isDisposable` is only meaningful per part.

Must-use (`rules/disposal/must-use.ts`): `heldType(type, part => isFuture(part) || isResult(part) || isDisposable(part))`; composition is the generic held walk, so a tuple/struct/union/`Result?` holding one is must-use. Not memoized. Unbounded `T` is not must-use. Note a separate predicate set (`awaitedOf`, `wellKnownArguments(result)`) rather than a property.

Kinds of `dispose` (`disposeKindsOf`): the `dispose` candidates' marks instantiated at the type; feeds `ownValueKindsOf` in `value-kinds.ts`. So a value's data kind depends on disposal search results (a property of the type derived from a function lookup).

Lifetimes (`rules/lifetimes/`, 72 entries tables in the checker overall, 8+ for lifetimes): per-type facts are only `relevance` and `handles` in `rules/lifetimes/facts.ts`; function summaries, reach states, SCC groups are per function, outside this inventory. `type-reach.ts` is a separate walker (`topHandlesOf`, `innerOf`) over `heldPartsOf` with its own `seen` set keyed by `typeKey` (not `TypeCycle`). Unknown policy is a parameter (`'anything'` vs `'nothing'`), giving two cached tables (`lifetime handles`, `lifetime known handles`) for one function.

Flag: PUN in `Handles = 'any' | ReadonlySet<NominalEntity>`: `'any'` means "any handle at all", not the `any` type; `anyReach` constant duplicates the idea of top.

## 3. Marks, kinds, mark parameters (spec 9)

Three separate things share the word "kind/mark":

1. The mark of a function (`function-kinds.ts`): written head word, else a named mark parameter (`M fn`, `Self.Mode fn`), else a fields function's `fieldsKindOf`, else `simple`. Memoized per declaration (`function kinds` entry).
2. The data kind of a value type (`value-kinds.ts`): `live` for `staysInProcess` handles, else the kinds of the `dispose` candidates (`disposeKindsOf`) of a confined nominal; composition over written parts; `function` holds none (Rule 2), `parameter` holds none (Rule 3), `associated` is its bounds' marks (`boundKindsOf`), `match` is its cases'.
3. The mark parameter itself (`qualifiers.ts`): a type parameter whose `in` union holds only literals of `Mark` is a mark parameter (`order: markOrder, mayBeBottom`), only of `Sendability` a sendability parameter.

Composition of data kind (`heldKindsOf`):
- Per declaration (`declaredKindsOf`, entity-keyed): `marks` (parts no parameter decides) and `dependent` (parts a parameter decides: a parameter, a computed type, or a type with its own kind). Instantiating substitutes into `dependent` only (`composedKindsOf`).
- `holdsNoKind` shortcut: `primitive, literal, function, parameter, error`.
- Recursive and computed types: `walkedKindsOf`, a full walk (`writtenTypesOf`) with `TypeCycle` and an extra `nestingBound = 8` per declaration (own guard, line 209).
- Nominal types whose declaration only passes arguments through (`passesArgumentsThrough`) are composed with no key.
- Result is a list `readonly Type[]` (distinct non-simple marks, outermost first); more than one entry means "holds both kinds" and is refused (`heldKindRefusal` in `rules/kinds/signature-kinds.ts`: `const [first, other] = valueKindsOf(type); if (other !== undefined) holdsBothKinds`).
- Unions: `composedKindsOf` for non-nominal = `ownValueKindsOf` + kinds of `writtenPartsOf` = members.
- Extern types: `writtenPartsOf` returns `type.arguments` always; the sendability walk (`heldPartsOf`) returns `externHeldOf`, which honors `@Holds`. The banner of `value-kinds.ts` says this is deliberate ("every one whatever its @Holds says, since a native may give back a value of an argument the handle only watches").

Open/unknown handling for kinds: three coexisting answers for an unbounded type parameter `T`:
- `valueKindsOf(T) = []` (passes through)
- `lackedKind(T, DataKind<K>)`: `marksAllowedBy(...) ?? (held.length === 0 ? [simpleMark] : held)` -> `[simple]`, so unbounded `T` meets `DataKind<"simple">`
- `mayBeOfKind(T)`: `marks === undefined || some non-simple` -> true (an unbounded parameter may be of whatever kind)
The last is used for rejecting struct defaults (`rules/kinds/data-kinds.ts:142`). These answer "what kind is T" three ways: none, simple, maybe.

Function marks and the call rule: `kindAdmits(code, callee, same) = markOrder.below(callee, code, same)`; `resolution/applying/call-kinds.ts` applies it per call; `resolution/conformance/kind-settling.ts` settles mark variables to the least member (`simple` if `mayBeBottom`, else the code's mark for the head parameter).

Flags:
- PUN: `simpleMark` means (a) "unmarked", (b) "a type that holds no kind" (`fieldsKindOf` returns `simpleMark` when `kinds.every(sameMark)` fails or none, i.e. also for the both-kinds error case, `function-kinds.ts` `fieldsKindOf`), (c) bottom of `markOrder`, (d) the kind `lackedKind` assigns to a kind-less value. The value-kind list `[]` and `simple` are the same fact spelled two ways (`distinctKinds` strips `simple`; `withKindBound` adds `DataKind<"simple">`; `isSimpleKindBound`).
- DUP: "is this union/type a set of mark literals": `qualifierParameterOf`+`literalsOf` (`qualifiers.ts`), `isBoundTo(...)` (`function-kinds.ts`, for associated types), `isLiteral(lower,'simple')` (`mark-orders.ts`), `isSimpleMark`, `persistenceOf` (each tests `kind === 'literal' && value === ...` by hand). `isMarkVariable`, `isOneKind`, `isMarkParameter`, `standsForOneKind` all re-derive from these.
- TWO: marks compared by `sameMark` (`mark-orders.ts`, structural on literal/parameter/associated) vs `sameType` (identity). `fieldsKindOf` uses `sameMark`, `heldKindRefusal` uses `sameType(first, own)`, `markOrder.below` takes a `same` callback. Three comparison functions for one equivalence.
- DIFF: order joins disagree on failure. `markOrder.join` returns `undefined` for two distinct non-bottom marks (partial order, no top); `sendabilityOrder.join` returns `plain` (chain with top). `QualifierOrder.settlesLeast` differs per order too (`true` for mark, `false` for sendability).
- The mark/sendability orders are "not subtyping": "They order these two types alone, not their members as subtypes" (`mark-orders.ts` banner); fitting reads them at function-type slots (`types/fitting/fit/parts.ts`).

## 4. Equatable and map keys

Not found as a property or trait. Evidence:
- No `Equatable`/`Hashable` in `src/` (grep, 0 hits in checker; `Comparable` is a declared prelude trait, `src/stdlib/prelude/prelude.ista:1221`).
- Spec: "`==` is built in for every type" (`types/unions/equality.ts` banner); "an `any` value can be a map key" (`docs/spec/08-generics-and-traits/03-trait-objects.md`); `Map<K, gives V>` declared with unconstrained `K` (`prelude.ista:17`); stdlib text says `==` and map keys compare `Zone`/`Decimal` by canonical value.
- What exists is a pair relation: `comparable(first, second)` (`equality.ts`): `error` or `Never` on either side, two literals of one base (or `keys`), or `sameType`; plus `comparableAsMembers` (member parameters: every member against every member) and literal-set decisions (`decided-conditions`). Function values, handles (compare by identity), `any` (compare "types then values") are all equatable, no check.
- Map key restrictions in JSON are `Stringable`/`Parsable` (spec 8.4 table: "map keys in JSON"); in the checker those are ordinary declared traits, only enforced where code calls `String(x)`/json codecs, not at `Map<K,V>` formation.
- Runtime side: `src/definition/values/equality.ts` and `src/foundation/language/values.ts` define value equality (not checker).

So: no "undecided" notion; "usable as a map key" is not a checked property of the type, and "equality of closures/handles" has no checker model.

## 5. JSON and boundary encodability (spec 17.4; `rules/boundary/`)

`JsonForms` (`json-forms.ts`) computes a `DerivedForm | none` per type (`#form`):
- `tuple` -> tuple; `anonymous` -> record; `recursive` -> form of unfolding; `nominal` -> if a codec is declared for it (`declaresWitness` either direction) `none` (use the declared one) else record/enum/`#opaque`;
- `literal` -> literals; `union` -> `literalsForm(union)` only if every member is a literal, else `none` with `unionHasNoForm`;
- `function`, `any` -> `none` with a reason; `primitive, parameter, associated, field, keys, mapped, match, error` -> `none` with no reason (met only through declared witnesses in the `json` module or bounds).
- `#opaque` (shared/extern struct): host value or `sendable` handle -> `host`; confined host handle -> `host` only if `checker.disposalOf(type).kind === 'function'`; else none.

A derived codec "exists when everything it holds meets the trait" (`#partMissing` via `witnessesFor(inner, partType, constraint)`; parts from `partsOf(form)`: fields not skipped/overridden, enum variant fields, tuple elements, literal bases, host type arguments, nothing for handles). Recursion: `TypeCycle` per direction (`#deciding`), "counts as meeting while being decided" — same coinduction as sendability, third separate guard.

Composition:
- Struct fields, tuple items, enum variants: through each part's codec (a conformance search, not a direct walk).
- Generic arguments: only for host extern values (their type arguments); std containers get codecs declared in the `json` module (witnesses, no form).
- Union: only literals; `T?` has declared codecs in `json`. No general union encoding; a union of structs is never encodable.
- Function: never. `any`: never to derive; `any(Encodable)` writes the inner value (declared).
- Type parameter: by bound only (`T is Encodable`); unbounded: not encodable. Open/computed: `none, reason: undefined`.

Encodable/Decodable imply Sendable (`derived-traits.ts` `codecDerivation.lacking = site.toHost ? undefined : unsendable(site, type)`). So the answer depends on the use site (`UseSite.toHost`): same type, same trait, different answer at host boundary (disposable host handle crosses but isn't sendable). Cache keys include `host ` prefix for root goals (`root-goals.ts KeptGoals.found`), but `meetingKey` (`meetings.ts:40`, used inside a search, `SearchGoals`) is `goalKey(type, constraint)` with no `toHost`, and no `onValues`; this is coherent only because one search has one root site. Worth verifying; not demonstrated as a bug.

Host boundary (`host-boundary.ts`): extern params must meet `Encodable` (`write`), results/constants `Decodable` (`read`), `Future<T>` result unwrapped by `outcomeOf`; extern constants must also be `isSendable` (resource constant check), a direct sendability call outside conformance. "Host type" is derived from "extern type declared outside std" (`surface/host-externs.ts isHostType`), not from an annotation.

Flags:
- DUP/TWO: three places enumerate "parts a codec crosses": `partsOf(form)` (json), `heldPartsOf` (sendability, which for a host value gives `externHeldOf`), `writtenPartsOf` (kinds). They differ on extern types (`@Holds` vs arguments) and on functions.
- DIFF: a codec's "recursive counts as met" (`TypeCycle`, `onCycle = undefined` meaning no missing) vs sendability's (`TypeCycle`, `onCycle = false` meaning not picked). Inverse polarities of one coinductive rule, hand-set in each call.
- The `reason: undefined` vs `reason: string` on `none` is a pun: "no form here, ask witnesses" and "can never have a form".

## 6. Trait conformance and witnesses (spec 8.2, 8.4; `types/traits/`, `resolution/conformance/`)

Entry: `meets(site, type, constraint)` = `witnessesFor` (root goals, memoized) -> `conform(meeting, search)`:
1. `type.kind === 'error'` -> failed.
2. `derivationOf(trait)` (`derived-traits.ts`: table keyed by well-known declaration: `Sendable`, `Inert`, `DataKind`, `Encodable`, `Decodable`) -> `derivation.lacking(site, type, constraint)`.
3. else `associatedShortfall` (required associated types; a union "never has" one).
4. `fieldGetters` for required fields (stored field, else a getter witness).
5. `functionWitnesses`: per required function `chooseWitness` (declared candidates by ADL / constraint requirements), result must `sameType` the required result; if none declared: `undeclaredWitness` -> union through members (`throughMembers`, needs `objectUnsafety` ok and every member meets) or `derive` or "lacks".
Depth bound `maximumDepth = 16` (`witness-outcomes.ts:30`), duplicated name/value at `types/inference/bounds.ts:80`.

Composition across forms:
- Union: through members if the trait is object safe; or declared for the union whole; no associated types.
- `any`: its constraints are `knownConstraints`; conversion `meetsAny` uses `metInstantiation` (variance-aware), `absorbs` uses exact `meets` (normal form of a union). Two rules by design (documented in `trait-objects.ts` banner).
- Parameter: `knownConstraints = constraintsOf(declaration)` (+ `meeting` struct); bounds act as requirement candidates (`requirementsOn`, origin `constraint`).
- Associated type `T.X`: bounds from the declaring trait's requirement substituted (`boundsOf`); `field` type `S["k"]`: from struct constraint entries (`entryRules`); mapped: `mappedStructConstraint`.
- Computed (`match`): `knownConstraints` is `[]`.
- Function type: no traits except the derived ones (via sendability) and `Inert`.
- Recursive: unfolded by the specific derivation; for declared traits the search stack makes `(type, constraint)` coinductive (`silentMeets`, `Meets.enter`).

Entailment between constraints, for open types: `constraintsImply(given, needed)`: identical constraint (`sameConstraint`), or `Sendable`/`Inert` through `impliedSendability`, or `DataKind<K>` through `marksAllowedBy`. "Traits declare no supertraits, so this is all one implies of another" (banner). Used by `known-constraints.ts rulesImply` (struct entries) at 1 call site. Hard-coded lists: `sendableTraits`, `wellKnown.inert`, `wellKnown.dataKind`.

User-writable constraints on a parameter (`is`/`in`), and how each is checked at an argument (`parameter-bounds.ts boundWitnesses`, in this order): (1) member union (`T in U`) via `standsForMember`/`isOneMember`; (2) struct constraints (`T is struct { ... }`) via `goals.structMet`; (3) each trait via `goals.witnesses`. Which properties can be written as a constraint:

| Property | Written as | Checked by |
|---|---|---|
| Sendable | `T is Sendable` | derived `lacking = isSendable` |
| Inert | `T is Inert` | derived `lacking = isInert` |
| DataKind | `T is DataKind<"live">`, `type X in Mark` | derived `lacking = lackedKind` |
| Disposable | `T is Disposable` | ordinary trait: needs a declared `dispose` witness |
| Encodable/Decodable | `T is Encodable` | derived codec or declared; implies Sendable unless `toHost` |
| Mark / sendability value | `M in Mark`, `K in Persistence`, `S in Sendability` | `isOneMember` (member union) |
| Struct shape | `T is struct { f: X, [_] is Y }` | `structShortfall` |
| Associated bound | `type Mode in Persistence`, `type X is Trait` | `boundShortfall` in `associatedShortfall` |
| `any` object | `any(A & B)` | `meetsAny`, `objectUnsafety` |
| Equatable, map key, Send-ness of a function, finiteness, parametricity, handle-ness, must-use | not writable | n/a (equatable: built in) |

Flags:
- TWO: a property can be "met" three ways: derived rule (`Sendable`), declared function witness (`Disposable`), structural entailment (`constraintsImply`, `entailed`/`knownShortfall` for struct entries). Each uses different vocabulary ("lacks", "shortfall", "isn't known to be").
- DUP: `isOneMember` (in `member-arguments.ts`) and `hasMember` (`unions/unions.ts`) and `standsForMember`; `boundShortfall` re-implements the `isOneMember` check inline; `memberUnionOf` for associated types (`member-bounds.ts associatedMemberUnion`) computes the intersection of several unions by hand (`membersOf(first).filter(hasMember)`), which is a meet on unions done outside the union code.
- DUP: `boundKindsOf`/`mayBeOfKind` redo the member-union-or-marks branch twice (`data-kind.ts` lines 30-60).
- PUN: `requiredFunctions(...).some(name === 'dispose')` identifies "Disposable-like" by member name.
- The mark of a requirement can be an associated type of `Self` (`Self.Mode fn`), so conformance of a trait also decides marks of its functions (`instanceMeetsKind`, `declared-witness.ts`).

## 7. Parametricity and kinds-of-parameters (`rules/parametricity/`, `rules/kinds/`)

Parametricity is a property of (function, type parameter), not of a type: `opaqueParametersOf(declaration)` -> set of `TypeParameter`. A parameter is concrete if `isConstrained` (member union, pack, has trait constraints, or another parameter's constraint names it), an unannotated extern (std externs need `@_Parametric`), a mocked function, or flows/reached calls use it non-opaquely. `opaquelyNamed(type, parameter)` (`opaque-types.ts`) decides "type names the parameter only where layout ignores it": `parameter` itself, tuple elements, function params/result (not pack or mark), anonymous fields, nominal args when the declaration's own layout names it opaquely in turn and its declared parameter is unconstrained; never inside union, `any`, computed, recursive, `Instance`. Memoized per function with `cyclic standIn` "all concrete".

Flags:
- DUP: `layoutParts` (`opaque-types.ts:86`) reimplements `heldPartsOf` / `writtenPartsOf` for the four nominal declaration kinds.
- PUN: `default: return false` in `opaquelyNamed` means both "not opaque" and "do not know" (a union is concretely refused, `any`/`recursive` likewise); no `never` exhaustiveness.
- It is the third guard idiom: a `Set<string>` `laidOut` threaded as a parameter, not `TypeCycle`.

`rules/kinds/`: `checkDataKinds` (`data-kinds.ts`) and `checkSignatureKind` (`signature-kinds.ts`) judge every value type a body computes against its function's mark by `valueKindsOf`; not a property computation, a consumer. `checkNamedMark` validates `M fn`.

## 8. `types/properties/` summary (6 files, 743 lines)

- `finiteness.ts` (124): `holdsItself`; guard `Set<StructDeclaration | string>` keyed by declaration (not whole type) because arguments may grow; uses the global `typeKeys` import, others use `checker.typeKeys` (DIFF in access path).
- `handles.ts` (64): identity of a declaration: `value | instance | global | process`; `isConfined = instance|process`; `staysInProcess = process`; `isHandleDeclaration = !== value`. Source of three booleans from one 4-valued enum.
- `held.ts` (111): the shared walk. `heldPartsOf` switch with exhaustive `never`. `mapped` includes named fields and value but not keys.
- `qualifiers.ts` (50): mark/sendability parameter detection.
- `type-cycle.ts` (35): `TypeCycle` coinductive guard, keyed by `typeKey`, caller passes `onCycle` value (so polarity is per call site).
- `value-kinds.ts` (359): kinds, with its own walker `writtenTypesOf` (with `nestingBound = 8`), `writtenPartsOf`, `caseTypesOf`.

## 9. Cross-cutting findings

Recursion/cycle handling: 8 distinct mechanisms for a per-type property.
1. `TypeCycle` (typeKey set): held walk, value-kinds walks, json (x2 directions) — `types/properties/type-cycle.ts`.
2. Ad hoc `Set` by key/declaration: `finiteness.ts`, `type-reach.ts` (x2), `opaque-types.ts` (`laidOut`).
3. Entry tables with `cyclic: { standIn }`: declared/walked/composed kinds, opaque parameters, lifetime tables, `type match` tables.
4. Coinductive search stack: conformance (`Meets.enter`, `SearchGoals`).
5. SCC fixpoint: variance (`lattice.ts`, `stronglyConnected`).
6. Depth bounds: `nestingBound = 8` (`value-kinds.ts:209`), `maximumDepth = 16` (`witness-outcomes.ts:30` and `inference/bounds.ts:80`), expansion cut (`rules/expansion/`).
7. Graph minimization for recursive types (`identity/recursive-terms.ts`).
8. Expansion graph cutting of fields (`rules/expansion/edges.ts`), which gives other walks "finitely many types".

Walkers over "what a value holds / is made of": `heldPartsOf` (held.ts), `writtenPartsOf` (value-kinds.ts), `layoutParts` (opaque-types.ts), `holds` (finiteness.ts), `topHandlesOf`/`innerOf` (type-reach.ts), `usage-walk.ts` (variance), `partsOf(form)` (json-forms.ts), `typeChildren` (generic, `types/parts/type-children.ts`), expansion `edges.ts`. At least 9 switch-by-kind walkers; the nominal-declaration branch (struct fields / shared value / enum variants / extern args) appears in `held.ts`, `value-kinds.ts`, `opaque-types.ts`, `json-forms.ts`, `finiteness.ts` (struct only), `rules/lifetimes/summary.ts` (listed in the `ExternStructDeclaration` grep).

Memoization policy: keys differ per property. `typeKey` (alias-blind identity): kinds, relevance, handles. `spelledKey` (keeps aliases/spelling; "a result computed from a type's spelling... never answers one spelling with another's"): disposals, json forms, root goals. Per declaration: declared kinds, function kinds, variances, opaque parameters. Uncached: sendability walk, must-use, mark/implication helpers, finiteness, object safety.

Open-parameter policy per property (answers to "undecided yet"):
- Sendable/Inert: no (plain) unless bounded.
- Relevance: `depends`.
- Disposable / must-use: no unless bounded.
- Kind: `[]`, `simple`, or `may` depending on the function asked (3 answers).
- JSON: `none`, only bounds.
- Parametricity: concrete.
- Finiteness: finite.
- Variance: invariant for computed.
- Handle reach: explicit `Unknown` policy parameter.
- Conformance: entailed only if given constraints imply (`constraintsImply`, `entailed`).

So exactly one property (relevance) has a proper three-valued answer and one (handle reach) takes the choice as a parameter; the rest silently choose the conservative side per property, and the conservative side is "no" for positive properties (sendable, disposable, encodable) but "yes" for negative ones (relevance `depends` still counts as `!== 'no'` in `reachesDisposable`).

Other notes:
- Two places say "a property implies another": `constraintsImply` hard-codes `Encodable => Sendable => Inert => DataKind<"simple">` and `sendableTraits`; `derived-traits.ts` repeats it as `lacking` rules (`codecDerivation`); the prelude comments repeat it (`json.ista`: "Each implies Sendable"); `well-known/index.ts` doc repeats it.
- `isSendable` is used in `host-boundary.ts:45` after `crossesToHost` has already met `Decodable`, a manual second check of the implied property that conformance skips under `toHost`.
- `any` types: sendability/inertness decided by their traits only (`impliedSendability`), kind hidden (spec 9.1), disposable only via required `dispose`; JSON none; equality built in.
- Unions: the only form where the same property composes differently per property: sendable/inert/kinds = all members (join); disposable = false; JSON = literals only or declared optional; conformance = through members if object safe; parametricity = never opaque.
- The `Type` forms `keys`, `mapped`, `field`, `associated`, `match` are treated as `opaque` by `isOpaque` and as "unknown" by relevance, but sendability treats `keys` and `mapped` as `sendable` (default branch) and `field|associated|match` by bounds, and `ownSendability(match)` is `plain` since `knownConstraints(match) = []` while `known-constraints.ts` banner says computed types meet what their parts meet.
