# Derived traits and hardcoded properties: inventory

Evidence for "could these be declared in .ista (auto traits / implements clauses)?". Not a design.
Paths are relative to `src/compiler/checker/` unless they start with `src/` or `docs/`. Snapshot: main @ f768a0405.

## 0. The map in one table

| Property | Prelude/std declaration | Where the rule lives | Shape of rule | Components read |
|---|---|---|---|---|
| `Sendable` | `trait Sendable` (prelude.ista:1076), empty | `types/traits/derived/sendability.ts` (`sendabilityOfValues`, `ownSendabilities`) + `resolution/conformance/derived/derived-traits.ts` (`unsendable`) | conjunction over held parts (as a join of levels in a 3-point lattice) | `heldView`: struct fields, every variant's fields, shared struct's value fields, extern `@Holds` else type args, tuple elements, anon fields, union members, mapped fields+value, meet sides, difference `of` |
| `Inert` | `trait Inert` (prelude.ista:1078), empty | same fold, threshold `Tethered` instead of `Never` | conjunction over held parts | same |
| "relevance" (may reach a disposable, 'no'/'depends'/'yes') | none (internal) | same fold, `ownRelevance` | max (disjunction) over held parts, 3-valued | same |
| `DataKind<K>` | `trait DataKind<K: Persistence>` (prelude.ista:1080), empty | `types/properties/value-kinds.ts` (`valueKindsOf`), `types/traits/derived/data-kind.ts` (`lackedKind`, `boundKindsOf`), `kind-bounds.ts` (implicit bounds) | union of parts' kinds spreading upward; trait = "union within K" | `handledView`: *written* field types, every extern type arg (ignores `@Holds`), type `match` cases |
| `Encodable` / `Decodable` | `stdlib/json/json.ista:18,20`, with required functions | `rules/boundary/json-forms.ts` (`#formsByKind`), `rules/boundary/codec-parts.ts` (`partsOf`), `derived-traits.ts` (`codecDerivation`) | conjunction over *codec parts*, each judged by conformance (recursive trait search, coinductive) + per-form restrictions + Sendable | record fields (minus `@JsonBigInt`/`@JsonSkip`), variant fields, tuple elems, literal bases, difference left, host value's type args (handles: none) |
| `Disposable` / disposability | `trait Disposable { fn dispose(self: Self) }` (prelude.ista:1082) | `rules/disposal/disposal.ts` (`disposeCandidates`, `disposalOf`), `types/traits/derived/disposable.ts` (`isDisposable`) | own-only (no propagation); nominal: a `dispose` exists and type is an "owned handle" | none (propagation happens via "relevance"/Inert) |
| handle identity (`shared`/`sendable`/`live` extern, `shared struct`) | declaration words | `types/type/handle-declarations.ts` (`identityOf`), `types/properties/handles.ts` (`isTethered`, `staysInProcess`) | fixed table by declaration kind + modifier | n/a |
| fn `sendable`/`inert` modifier | `Fn<…, gives Send: Captures = Captures>` (prelude.ista:562), `Tethered`, `Disposing`, `Captures` (555–557) | `types/type/functions/function-qualifiers.ts`; closures: `constructs/closures/nested-types.ts:131` (`capturedSend`) | closure `Send` = union of captures' levels (conjunction for thresholds) | captures (a captured `let` as its `Cell`) |
| fn `live`/`ista` modifier (mark) | `Fn<…, gives Kind: Persistence = Never>`, `Live`, `Ista`, `Persistence` (prelude.ista:44–46) | `types/type/functions/code-kinds.ts`, `types/marks/` | not a data property: a function value is simple data | n/a |
| `confined` | head word | function body check (§6.1) | written claim, checked; not derived for types | n/a |

## 1. Rules per type form

### 1.1 Sendable / Inert / relevance (one fold)

Representation: a value's **level** is a `Send` type within `Captures = Tethered | Disposing`: `Never` (sendable), `Tethered` (inert), `Captures` (plain). `ValueSendability = { level, relevance }` (`contexts/context.ts:321`). One fold per type, cached as a checker entry (`types/traits/derived/sendability-entries.ts`, `programSendability`).

`sendabilityOfValues` (sendability.ts:106) = `foldValue(heldView(checker), type, {...})`:
- `own(part)` = `ownSendability(part)` (table `ownSendabilities`, sendability.ts:160) + `ownRelevance(part)`.
- `join` = union of levels, max of relevance. `meet` = meet of levels, min relevance (a value of `A & B` is a value of each side).
- `again` (cycle) = `holdsNothing` = `{ level: Never, relevance: 'no' }`: **coinductive**, "a recursive type is sendable unless something in its cycle isn't".
- `settled`: stops once level ⊇ `Captures` and relevance `yes`.

Own level per type form (`ownSendabilities`):
| Form | Own level |
|---|---|
| primitive, literal, anonymous, tuple, union, meet, difference, keys, mapped, recursive, error | `alwaysSendable` → `Never`; their parts decide |
| function | `part.send` (its declared `Send` slot); captures are **not** parts (`heldView.function = none`) |
| nominal | `unlessDisposable(isTethered(decl) ? Tethered : Never)`: disposable → `Captures`; shared struct / `extern shared` / `extern live` → `Tethered`; struct, enum, plain extern, `extern sendable` → `Never` |
| parameter, variable, associated, field (`S["k"]`), any | `unlessDisposable(constrainedSendability)` = `impliedSendability(knownTraitsOf(part))`, `Captures` if its constraints require `dispose` |
| match (unreduced type `match`) | `constrainedSendability` (no `unlessDisposable`) |

Held parts (`heldView`, value-walk.ts:73; `partsByKind` :155): struct → fields (checked, instantiated); enum → all variants' fields; shared struct → `sharedValueOf(type).fields`; extern struct → `externHeldOf` = `@Holds<X>` elements else type arguments (`rules/lifetimes/type-facts/externs.ts`, `externHeldOf`); opaque nominal parts → type arguments; tuple → elements; anonymous → field types; union → members; mapped → named fields + value; meet/difference → `guaranteedTypesOf`; recursive → its unfolding; function, match, parameter, variable, associated, field, keys, any, primitive, literal → none.

`ownRelevance` (sendability.ts:135): `'no'` if own level ⊆ `Tethered`; else `'depends'` if `isOpaque(part) && !isDisposable(part)` (type param, computed type); else `'yes'`. A function with a variable `Send` says `'yes'`.

Meeting the trait (`derived-traits.ts`): `Sendable` ⇔ `level ⊆ Never`; `Inert` ⇔ `level ⊆ Tethered` (`wordLetsCapture`). Special path `sendabilityAt`: at a clash-check site, type params "meeting every bound" are taken as holding nothing, recomputing the fold uncached (`takenAsNothing`).

Per type form, summarised:
- primitive / literal: sendable.
- struct / enum / tuple / anonymous struct / union / mapped: sendable iff every held part is (conjunction); inert likewise.
- shared struct: own `Tethered` (never sendable); inert iff no `dispose` and its value's fields are inert.
- extern struct: `extern struct` (value) and `extern sendable struct` (global handle): own `Never`, parts = `@Holds` else type args. `extern shared` / `extern live`: own `Tethered`. Any with a `dispose`: `Captures`.
- function type: its declared `Send` slot. Closure: `Send = capturedSend(captures)` = union of captures' levels (nested-types.ts:131), a captured `let` as `Cell<T>` (a shared struct → `Tethered`, plus `T`'s level).
- `any(...)`: by its trait bounds (`impliedSendability`), no structural look inside.
- type parameter / variable / associated type / `S["k"]`: by known trait bounds (`knownTraitsOf`); unconstrained → `Captures` (plain), relevance `'depends'`.
- `Never`: conformance skips every derivation for `Never` (`resolution/conformance/conformance.ts:213`).
- recursion: coinductive via `ValueWalk` path (Tarjan lowlink caching).

### 1.2 DataKind<K> and a type's data kinds

`valueKindsOf(type)` (`types/properties/kind-entries.ts`, `value-kinds.ts`): kinds are a type within `Persistence` (`Never` = simple). Rule: **union** of the kinds of every part (`handledView`), plus each part's own kind (`ownValueKindsOf`, value-kinds.ts:228):
- primitive, literal, function, parameter, variable, error: `holdsNoKind` (value-kinds.ts:248) → simple. A function value is simple data whatever its mark; a type parameter's value is simple (passed through generic code).
- associated, field (`S["k"]`): `boundKindsOf` → kinds its bounds allow (`marksMeeting` over `knownOf`), or members' kinds when bounded `in` a union; simple if none.
- nominal with `extern live struct` (`staysInProcess`): `Live`.
- nominal tethered (shared struct, `extern shared`, `extern live`): `disposeKindsOf` = union of the marks of `dispose` candidates taking it (rules/disposal/disposal.ts:75). So a `Slot` is `Ista` because its runtime `dispose` is `ista`; `Future<T,K>` is `K`.
- other nominal (struct, enum, plain extern, `extern sendable`): simple own; parts: written fields (fields typed only by default skipped), every variant, every extern type arg regardless of `@Holds` (`handledView`, value-walk.ts:91).
- unreduced type `match`: union of its cases' types.
- meet/difference/tuple/anonymous/union/mapped: union of parts.
- recursion: per-declaration `DeclaredKinds { marks, dependent }` composed per instantiation; recursive types walked whole (`walkedKindsOf`), cycles via entry `standIn: simple`.

Trait: `DataKind<K>` is met iff `valueKindsOf(type) ⊆ K`, or for an opaque type the bound marks ⊆ K (`lackedKind`, data-kind.ts). Covariant in `K` (§8.4).

Implicit bounds (`kind-bounds.ts`, `withKindBounds` at :113, called from `constructs/declarations/conditions/index.ts:197`, `constructs/declarations/bodies/index.ts:178`, `types/traits/conditions/common-conditions.ts:163`): an associated type requirement, and each field a shape entry names, gets an added `DataKind<marks its shape implies>`, else `DataKind<Never>`, unless a trait already bounds its kind or it is `exactly`/`within` a type. This is a hardcoded default-bound insertion.

Rule shape: "any component has it" (kind spreads upward; a value holding live data anywhere is live); the trait then is the dual conjunction "every component within K".

### 1.3 Encodable / Decodable (derived codecs)

Declared traits with required functions; derivation fills the witness when none is declared. Rule (`json-forms.ts`, `#formsByKind` :224; `codec-parts.ts`, `partsOf` :47):
| Form | JSON form / parts |
|---|---|
| struct (no declared codec) | record of fields; parts = fields without `@JsonBigInt`/`@JsonSkip` |
| enum | record per variant + tag; parts = all variants' fields; refused if a field is named the tag key (`tagTaken`) |
| tuple | array; parts = elements |
| anonymous struct | record of fields |
| literal | literal; part = its base |
| union | only `T | None` or a union of literals (`union-forms.ts`), else `noJsonForm('union')` |
| meet | first side with a form |
| difference | left side; part = `of` |
| mapped (keys unknown) | `deferred`, parts = named fields + value |
| shared struct / extern handle | `#opaque` (:285): a host type crosses (`host`, no parts) if not tethered or its `dispose` is a program function; else none (`handle`) |
| plain extern (host value) | `host`, parts = type arguments (`@Holds` ignored) |
| function | none (`noJsonForm('function')`) |
| any | none |
| primitive, parameter, variable, associated, field, keys, match, error | formless (primitives get declared codecs in json.ista; params must carry bounds) |

Each part must itself meet the trait via conformance (`partMissing`, `search.trait`), coinductive via `search.enter` ("a type whose codec is being decided counts as having it"). Plus `lacking` = must be Sendable, except at host sites (`site.toHost`) (`derived-traits.ts:81`, `codecDerivation`).

Opt-out/override: declaring either `toJson` or `fromJson` for a type (`#declaresCodecs`) disables derivation in both directions.

### 1.4 Disposable / disposability

`Disposable` is a normal trait with `dispose`; conformance is structural. But who may have a `dispose` is hardcoded:
- `disposeCandidates` (disposal.ts:168): only a std type whose module declares an extern `dispose` for it (runtime), or an "owned handle" (`isOwnedHandle`, :129): tethered (`shared struct`, `extern shared`, `extern live`) and not a std runtime extern. Plain structs, enums, `extern sendable`, value externs can never be disposable.
- `isDisposable` (derived/disposable.ts:63), per-kind table `disposability` (:37): nominal → `disposalOf(type).kind !== 'none'`; parameter/variable/associated/field/difference/any → `requiresDispose` (a bound trait requires a function named `dispose`, by name `disposeFunction`, or it is exactly/within a disposable type); everything else (struct-like forms, unions, functions, tuples, match…) → false. Combines through `askGuaranteed(..., some)`.
- No propagation: a struct holding a disposable isn't disposable; it is non-inert, relevance `yes` (that's how "reaching a disposable" spreads).

### 1.5 Handle identity and the head modifiers

`identityOf` (`types/type/handle-declarations.ts`): struct/enum → `value`; shared struct → `instance`; extern struct → `value` unless handle word: `shared` → `instance`, `sendable` → `global`, `live` → `process` (`externIdentities`). Words from `modifierGroups.handle` (`src/compiler/syntax/tokens/words/modifiers.ts`). `isTethered` = instance|process; `staysInProcess` = process.

Who reads identity: sendability own level, value-kinds own kind, disposal eligibility, JSON `#opaque`, `isHandleType` (13 files: copies, `==`, lifetimes).

Function head modifiers (`modifierGroups.send = ['sendable','inert']`, `implied: { sendable: 'inert' }`): sugar for `Fn`'s `Send` slot: `sendable` → `Never`, `inert` → `Tethered`, none → `Captures` (`sendType`, `sendabilityOf`, function-qualifiers.ts). `Send` is covariant, so subtyping between them falls out of set inclusion.

`live`/`ista` on a function → `Fn`'s `Kind` slot (`code-kinds.ts`). On an extern struct, `live` is a handle word (process identity) and also makes the data kind `Live`.

`confined`: a function claim about writes, checked against the body; witness must restate it. Not a type property, not derived.

### 1.6 Annotations that act as opt-ins

- `@Holds<X>` on an extern struct (externs.ts `externHeldOf`): replaces "holds its type arguments" for sendability/relevance, finiteness, lifetimes reach, must-use. Ignored by data kinds (`handledView`) and by codecs (`partsOf`). Examples: `Instance<T>` `@Holds<()>` → sendable for any `T`; `WeakRef<T>` `@Holds<()>` → inert; `Future` `@Holds<(T, _Waiters…, Fn…)>`.
- `@Sends` on functions: lifetimes (sends function args as copies); not a type property.
- `@UnboundedSize`: lifetimes sharing.
- `@MustUse`: must-use (separate fold).
- `dispose` declaration: makes a tethered type disposable → non-inert, non-sendable, adds its mark as data kind, and lets a tethered host type cross to the host as JSON.
- Declaring `toJson`/`fromJson`: replaces the derived codec.
- Type parameter / associated type bounds (`T: Sendable`, `T: Inert`, `type X: DataKind<Live>`): the only way to make an opaque type sendable/inert/kinded.

There is **no** way for a program to opt a type into or out of `Sendable`/`Inert`/`DataKind` directly: marker traits have no requirements and the derivation is consulted "whatever functions are declared" (derived-traits.ts `Derivation.lacking`).

## 2. Rule shapes, summarised

- Sendable, Inert: conjunction over held parts, with a fixed per-leaf "own" table (identity, disposability, function `Send`, bounds). Encoded as a join in a lattice, so both traits are one fold.
- relevance: disjunction (max) over held parts, 3-valued.
- DataKind: disjunction (union) of kinds over handled parts, leaf kinds from `extern live` and `dispose` marks; the trait checks the result against `K`.
- Encodable/Decodable: conjunction over codec parts through real trait conformance (so a part's declared codec counts), plus form restrictions and the Sendable requirement.
- Disposable: own-only, nominal, plus bound reading; eligibility list (tethered owned handles, runtime std externs).
- Components counted differ by property: `heldView` (sendability/relevance, finiteness, reach, must-use), `handledView` (kinds), `partsOf` (codecs).

## 3. Hardcoded implications (all of them)

`types/traits/trait-implication.ts` (157 lines) is the one home for bound-to-bound implication; banner: "Traits declare no supertraits, so this is all one implies of another."
1. `Encodable ⇒ Sendable`, `Decodable ⇒ Sendable`: list `sendableTraits = [sendable, encodable, decodable]` (:153), read by `impliedSendability` (:91) and `marksAllowedBy` (:125).
2. `Sendable ⇒ Inert`: via the `Send` lattice: `markedSendability` (:102) maps Sendable → `Never`, Inert → `Tethered`; `traitBoundsImply` (:31) checks `impliedSendability(given) ⊆ marked`.
3. `Sendable ⇒ DataKind<Never>` (and so every `DataKind<K>`): `marksAllowedBy` adds `simpleKind` when a sendable trait is given; `traitBoundsImply` returns true for any `DataKind` need when a sendable trait is given.
4. `DataKind<K1> ⇒ DataKind<K2>` for `K1 ⊆ K2`: generic variance path in `traitsImply` (any trait's instantiations by declared variance).
5. Generic witness implication (`witnessedForAll`): `any(given)` meets `needed` if a generic witness bounded by `given` exists. Not hardcoded per trait.

Duplicated statements of implication 1 at the type level (not bound level): `derived-traits.ts` `codecDerivation.lacking = unsendable` (except `toHost`), so "Encodable ⇒ Sendable" is enforced in two places with two mechanisms. Also restated in comments in `stdlib/json/json.ista:17,73` and spec §8.4.

Also modifier-level: `modifiers.ts` `implied = { sendable: 'inert' }` (a head writing both means `sendable`), the syntactic twin of implication 2.

Implicit bounds: `kind-bounds.ts` adds `DataKind<…>` to associated-type requirements and shape entries; `knownTraitsOf` feeds `impliedSendability`.

## 4. Which properties the function-type modifiers mirror

- `sendable fn` (`Send = Never`) ⇔ every capture is `Sendable`. `inert fn` (`Send = Tethered`) ⇔ every capture is `Inert`. Plain ⇔ anything. Exactly: closure `Send = capturedSend(captures)` = union of the captures' sendability levels, a captured `let` read as `Cell<T>` (nested-types.ts:131). A function type as a held part contributes its `Send` as its own level, so `Fn<…, S>` is Sendable iff `S ⊆ Never`, Inert iff `S ⊆ Tethered`. Generic `S: Captures` lets HOFs keep it (`Fn<…, S | Tethered>`).
- `Disposing` alone (`Fn<…, Never, Disposing>`): neither sendable nor inert (spec §6.4). Expressible only as `Fn<…>`.
- `live`/`ista` do **not** mirror `DataKind`: a function value is simple data; its `Kind` is the code's mark, checked by the data rule.
- Captures are invisible to every other fold: `heldView.function = none`, `handledView.function = none`; codecs refuse functions outright.

## 5. Size

Derivation-specific code (non-test lines):
| Group | Files | Lines |
|---|---|---|
| Sendable/Inert/relevance | `types/traits/derived/sendability.ts` 188, `sendability-entries.ts` 22, `resolution/applying/captured-sends.ts` 88 (diagnostics), closure send part of `constructs/closures/nested-types.ts` (~15 of 146) | ~313 |
| DataKind / kinds | `types/traits/derived/data-kind.ts` 79, `kind-bounds.ts` 134, `types/properties/value-kinds.ts` 260, `kind-entries.ts` 60 (also caches function kinds) | 533 |
| Disposable | `types/traits/derived/disposable.ts` 69, `rules/disposal/disposal.ts` (eligibility + kinds part, ~140 of 296), `disposal-entries.ts` 70 | ~280 |
| Implications + conformance hook | `types/traits/trait-implication.ts` 157, `resolution/conformance/derived/derived-traits.ts` 111 | 268 |
| Codecs (derivation, not lowering) | `rules/boundary/json-forms.ts` 382, `codec-parts.ts` 87, `union-forms.ts` 41, `surface/declared/json-form.ts` 156, `json-formless.ts` 21 | 687 |
| Identity / modifiers representation | `types/type/handle-declarations.ts` 38, `types/properties/handles.ts` 79 (half), `types/type/functions/function-qualifiers.ts` 122, `code-kinds.ts` 53, `src/foundation/language/well-known/marks.ts` 35 | ~290 |
| Shared walk (also used by finiteness, reach, must-use, relations) | `types/properties/value-walk.ts` 299, `externHeldOf` in `rules/lifetimes/type-facts/externs.ts` (~20 of 185) | ~320 |

Total: ~2,700 lines of non-test TS across ~22 files (26 files listed sum to 3,216 lines including partially-relevant ones). Tests directly on these: ~370 lines (derived/*.test.ts, never-traits.test.ts, value-walk.test.ts, json-forms.test.ts), plus conformance tests under `test/conformance/`. Consumers (not counted): `rules/kinds/` 542, `rules/lifetimes/` (relevance), `rules/disposal/must-use.ts`, `rules/boundary/host-boundary.ts`, `start-instances.ts`.

The part a declarable "auto trait" mechanism could plausibly replace is narrower: `ownSendabilities`'s structural rows + `trait-implication.ts`'s supertrait lists + `derivations` map ≈ 300–400 lines. The leaf rules (identity, disposability eligibility, `Send` lattice, data-kind leaves, codec form restrictions) are language semantics, not derivable from fields.

## 6. Duplication, missing seams, dead code

Duplication / double standards:
1. **Three "components of a type" enumerations.** `value-walk.ts` `heldView` and `handledView` (one walk, two views), and `codec-parts.ts` `partsOf` + `json-forms.ts` `#formsByKind` (a second per-kind walk). They disagree on externs: `heldView` uses `@Holds`; `handledView` uses all type args; `partsOf` uses type args for values, none for handles. Struct/enum/tuple/anon field listing is written in both `checkedFieldTypes`/`partsByKind` and `#record`/`#enum`/`partsOf`. The codec walk recurses through conformance (so declared witnesses count), the value walk through a fold (so they cannot); that is the real reason for two walks, and an auto-trait mechanism would have to pick one.
2. **"Encodable/Decodable ⇒ Sendable" stated twice:** bound level in `trait-implication.ts` `sendableTraits`, type level in `derived-traits.ts` `codecDerivation.lacking`. A supertrait (`trait Encodable: Sendable`) would be the single home for both; the language has none (banner of trait-implication.ts).
3. **Per-kind dispatch tables with drifting policies over the same 19 type kinds:** `ownSendabilities` (sendability.ts:160), `disposability` (disposable.ts:37), `partsByKind` (value-walk.ts:155), `#formsByKind` (json-forms.ts:224), `holdsNoKind` switch (value-kinds.ts:248), `holdsByValue` switch (finiteness.ts), `knownByKind` (known.ts). Minor asymmetries: `match` is `constrainedSendability` without `unlessDisposable` but `neverDisposable` in disposability; `difference` is `alwaysSendable` in sendability but `requiresDispose` in disposability (harmless, as its parts are walked, but two styles for one case).
4. **`unlessDisposable` wraps 6 rows** of `ownSendabilities` by hand, and `ownRelevance` re-asks `isDisposable`: disposability feeds sendability two ways.
5. **`isTethered` policy restated by four readers** with different extra conditions: sendability (own `Tethered`), value-kinds (`mayOwnKind`), disposal (`isOwnedHandle`: tethered and not runtime extern), JSON `#opaque` (`!isTethered || disposal is function`). One home for identity, but each consumer composes its own rule.
6. **Uncached recomputation** in `sendabilityAt` (derived-traits.ts:73) for `meetingEveryBound` sites: a second, uncached path through the same fold.
7. **Sendable vs DataKind implication** (`Sendable ⇒ DataKind<Never>`) is asserted in `marksAllowedBy` and `traitBoundsImply`, not derived from the fact that sendable leaves are never kinded; it holds only because `extern live` is tethered and only tethered types take a `dispose`.

Missing seams:
- No generic "derived trait" seam: `derivations` (derived-traits.ts:89) is a closed map of 5 well-known declarations, each with a bespoke `lacking`. A program-declared auto trait has no slot.
- No supertrait relation in traits; implications are a hardcoded list.
- Marker traits (`Sendable`, `Inert`, `DataKind`) are empty declarations whose meaning lives entirely in TS; nothing in the prelude declares their rule.
- `Send` lattice (`Tethered`, `Disposing`, `Captures`) is declared in the prelude, but which leaf gets which class is TS-only (`ownSendabilities`).

Spec gaps (spec vs code):
- §7.4's list of sendable forms omits anonymous structs, mapped types, meets and differences, and `any(...)`; the code handles all (anonymous/mapped by parts, meet as meet of sides, `any` by its bounds).
- §7.4 says a `sendable` extern handle is sendable when "its type arguments are all sendable"; the code reads `@Holds` instead when present (`Instance<T>` is sendable for any `T`).

Dead code: none found. Every export of `types/traits/derived/*`, `trait-implication.ts`, `value-kinds.ts`, `handles.ts` and `value-walk.ts` checked has at least one non-test consumer.
