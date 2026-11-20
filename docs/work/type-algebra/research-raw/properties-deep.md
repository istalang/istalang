---
description: verified research — every per-type property the checker computes (sendability, disposability, marks, equality, encodability, conformance, kinds), how each composes, its open-parameter answer, and where the preliminary scout was wrong; read when designing or reviewing the type-algebra proposal
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, research]
---

# Per-type properties in the checker: verified inventory

Paths are under `src/compiler/checker/` unless they start with `src/`. **[V]** means verified by reading the code, or by a throwaway test (marked "tested"). **[I]** means inferred, with the reasoning given. The throwaway tests live in the session scratchpad, not the repo. Each one checked a small program through `check.test-kit.ts` `reported`, or `compile.test-kit.ts` `compiledEncoded`.

## 0. Headline findings

1. **Bug, demonstrated: a derived codec's coinductive hypothesis leaks into program-wide root goals.** `JsonForms.#deciding` (`rules/boundary/json-forms.ts:121`, used in `derivedOf` at :143) is a `TypeCycle` that lives on the `JsonForms` instance. While type `A`'s derived codec is being decided, it answers "met" for `A`. Root goals for the parts reached meanwhile (`B`, `A?`) are entries kept program-wide (`root-goals.ts`). They record no read of `A`'s entry, so neither the entries' SCC stand-ins nor `SearchGoals`' provisional retraction (`witness-outcomes.ts`) can drop them when `A` then fails. Test program: `struct A { b: B, u: Int | String }` and `struct B { a: A? }`.
   - `writes<A>() + writes<B>()` reports only `writes<A>()` (code 5101). `writes<B>() + writes<A>()` reports both. `writes<B>()` alone reports one. (tested)
   - A silent probe gives the same leak: `type U = A | any(Encodable)` (union absorption asks `meets(searchSite, A, …)` through `resolution/conformance/trait-objects.ts` `absorbs`, kept in the `absorbed members` entries), then `live async fn main() -> Json: writes(B { a: none })`. This version reports **no diagnostic**, and lowering then throws `Unreachable: A type crossing has no codec to write; checking should have said so.` (`src/compiler/lowering/synthesized/boundary/codec-calls.ts:29`). Without the probe, it reports 5101. (tested)
   - The leak depends on field order: it needs the field that recurses (`b`) to come before the failing field (`u`).
   - It is the only cross-search hypothesis in the checker. The held walk's and the kinds walk's `TypeCycle`s are local to one total walk. Struct goals and member goals keep their hypotheses inside one `SearchGoals`. **[V]**
2. **The scout's `meetingKey` suspicion is refuted.** The key does omit `toHost` and `onValues` (`meetings.ts:40`). But no input can reach a collision:
   - Every site inside a search is spread from the root site (`silent(site)`, the `site` threaded through `conform`), so `toHost` is fixed per search.
   - `onValues: true` is set only on root meetings (`conformance.ts:225`), and `conform` runs those directly. They never go through `search.goals`, which is fed only by `searchGoalsAt` and `silentMeets` (:141, :296), and those build meetings without `onValues`.
   - Every other `searchSite(…)` inside conformance code (`trait-objects.ts:59/116/133`, `known-constraints.ts:358`, `met-instantiations`) goes through `witnessesFor`/`rootGoals`, so it starts a fresh search. **[V]**
3. **`keyof(S)` and unreduced type `match`es are judged by a different rule for each property** (tested):
   - `keyof(S)`: Sendable, but never Encodable, though every instantiation is a union of string literals, which derives a literals form.
   - `IdOf<T>`, with every case `String` or `Int`: not Sendable, not Inert, not Encodable. Its *kinds*, though, are the union of its cases' kinds (`value-kinds.ts` `caseTypesOf`).
4. **`S["k"]` takes its bounds' kind for conformance, not for the data rule** (tested). Take `S is struct { k is DataKind<"live"> }`:
   - unmarked code holding `s.k` gets no data-rule error, since `valueKindsOf(field) = []`;
   - `need<U is DataKind<"live">>(s.k)` meets its bound, since `lackedKind` reads the bounds;
   - by contrast, `T.D` with `type D is DataKind<"live">` in unmarked code is refused (5609).

   Spec §9.2's heading "What a type parameter computes has its bounds' kind" would cover `S["k"]`, but its bullet names only associated types and type `match`es.

## 1. Inventory

| Property | Computed in | Memo (key) | Unbounded `T` answers | Sound for its consumer? |
|---|---|---|---|---|
| Sendability level (one `Sendability` member or variable per held part, joined) | `types/traits/sendability.ts` `ownSendability` (:101), over `properties/held.ts` `walkHeld` | walk uncached; as a goal in `root trait goals`; the `isSendable` at `host-boundary.ts:45`, the `isCapturableBy` at `captured-sends.ts:39` and the `capturedSend` at `nested-types.ts:128` are uncached | `plain`: not Sendable, not Inert | yes: "no" for positive traits [V] |
| Relevance (`no`/`depends`/`yes`) | `sendability.ts` `relevanceOf` (:81), `ownRelevance` (:89) | `lifetime relevance` (typeKey, `rules/lifetimes/facts.ts`) | `depends` | yes: `reachesDisposable = !== 'no'` (`lifetimes.ts:155`), lowering counts it [V] |
| Own disposability | `types/traits/disposable.ts` `isDisposable` | nominal through `disposals` (spelledKey of unaliased type, `wiring/program/program-disposals.ts`); bounds uncached | false; true when a bound's trait requires a function named `dispose` | permissive for must-use, a lint; conservative elsewhere, since `T` is `plain` anyway [V] |
| Disposal (who disposes) | `rules/disposal/disposal.ts` `disposalOf`, `disposeCandidates` | `dispose candidates`, `disposals` (spelledKey, unaliased) | n/a (nominal only) | [V] |
| `dispose` kinds | `disposal.ts` `disposeKindsOf` | `dispose kinds` (spelledKey, unaliased) | n/a | over-approximates: every candidate, ignoring constraints (Rule 4) [V] |
| Must-use | `rules/disposal/must-use.ts` `mustUseAs`: `heldType(future ∨ Result ∨ isDisposable)` | none | not must-use; must-use when a bound requires `dispose` (tested: `T is Res` gives 5025) | permissive, a lint [V] |
| Data kinds of a value type | `types/properties/value-kinds.ts` `heldKindsOf` through `checker.valueKindsOf` | `declared kinds` (entity), `composed kinds`, `walked kinds` (typeKey); `holdsNoKind` and `passesArgumentsThrough` uncached | `[]`, transparent (spec §9.2) | yes, by transparency [I: a `T` value always comes from the caller, which names its type] |
| Kind a bound allows | `types/traits/data-kind.ts` `boundKindsOf`, `mayBeOfKind`, `lackedKind`; `constraint-implication.ts` `marksAllowedBy` | none | `boundKindsOf`: `[]`; `lackedKind`: meets `DataKind<"simple">`, fails `DataKind<"live">` (tested); `mayBeOfKind`: true | `mayBeOfKind` is the after-instantiation question, used only for default-typed fields (`rules/kinds/data-kinds.ts:142`) [V] |
| Mark of a function | `types/type/function-kinds.ts` `functionKindOf`, `kindOfFunction` | `function kinds` (declaration, `wiring/program/program-kinds.ts`) | n/a | [V] |
| Qualifier parameter (mark or sendability parameter) | `types/properties/qualifiers.ts` `qualifierParameterOf` | `qualifier parameters` (TypeParameter, via `standingFor`) | n/a | [V] |
| JSON form | `rules/boundary/json-forms.ts` `#form`, `derivedOf`, `partsOf` | `json forms` (spelledKey, unaliased); derived codec through root goals | `none` with no reason: met only by bounds | sound except the leak in §0.1 [V] |
| Trait conformance | `resolution/conformance/conformance.ts` `conform`; `derived-traits.ts`; `shortfalls.ts`; `union-traits.ts` | `root trait goals` (spelledKey + `host ` + `values `), `root struct goals`; `SearchGoals` per search (typeKey) | by `knownConstraints` (requirement candidates) and the derived rules | [V] |
| Implication between constraints | `types/traits/constraint-implication.ts` `constraintsImply`, `impliedSendability`, `marksAllowedBy` | none | n/a | [V] |
| Member bound (`in`) | `types/fitting/member-arguments.ts` `isOneMember`, `standsForMember`; `types/traits/member-bounds.ts` | not verified | a member parameter is accepted when all its members are | [V] |
| Handle identity | `types/properties/handles.ts` `identityOf` (value/instance/global/process) | none needed (declaration) | n/a | [V] |
| Handle reach (may, and must) | `rules/lifetimes/type-reach.ts` `handleReachOf(…, unknown)` | `lifetime handles` (policy `anything`) and `lifetime known handles` (policy `nothing`), both typeKey | `anything` or `nothing`, by policy | yes: a may/must pair read together in `escaping.ts` `cycleRelevance` [V] |
| Finiteness | `types/properties/finiteness.ts` `holdsItself` | none | ends the chain, so finite | yes: each concrete holder is checked with instantiated `fieldsOf` [I: `fieldsOf` substitutes, so `struct B { s: S<B> }` reaches `B`] |
| Parametricity (opaque parameters) | `rules/parametricity/opaque-parameters.ts`, `opaque-types.ts`, `flow-uses.ts` | `opaque parameters` (function declaration); cycle stand-in "all concrete" | concrete wherever unsure | yes: costs an instance, never a wrong one [V] |
| Variance | `types/variance/*` | `variances` (declaration); SCC fixpoint inside `varianceOf` | computed types make it invariant (`usage-walk.ts` banner) | yes [V] |
| Object safety | `types/traits/object-safety.ts` `objectUnsafety` | none (2 callers) | per constraint | [V] |
| Equality and map keys | **not a per-type property**: `==` is total. The checker has only the pair relation `comparable` and `decidedEquality` (`types/unions/equality.ts`); runtime and constant `==` and hashing live in `src/foundation/language/values.ts` | n/a | a type parameter decides nothing (`isKnown`) | [V] |
| Durability | **not found** as a property. Spec §14: "The compiler checks only those rules" (kinds); `live` data is what stays in its process (`staysInProcess`) | n/a | n/a | [V] |

## 2. How each property composes, form by form

Rows are `Type` forms; cells give what the property does at that form. `held` is `heldPartsOf` (`held.ts:62`), `written` is `writtenPartsOf` (`value-kinds.ts`).

| Form | Sendability level | Relevance (own) | Own disposable | Kinds | JSON form | Finiteness | Parametric (`opaquelyNamed`) |
|---|---|---|---|---|---|---|---|
| primitive, literal | sendable | no | no | none | literal: `literals`; primitive: `none` (declared witnesses) | ends | names nothing |
| union | own sendable; members joined | by parts | false | members' kinds | literals only; else `none` with a reason | ends | never |
| tuple | elements | by parts | false | elements | `tuple` | continues | elements |
| anonymous | fields | by parts | false | fields | `record` | continues (target by key) | fields |
| struct, enum | own sendable; `fieldsOf`/`variantsOf`, instantiated | by parts | false | declared marks, plus instantiated dependent parts, from **written** field types (default-typed fields left out) | record/enum unless it declares a codec | struct continues, keyed by declaration; enum ends | layout parts, if the declared parameter is unconstrained |
| shared struct | own `inert`, or `plain` if disposable; `sharedValueOf` fields | `yes` if disposable | `disposalOf` | written fields, plus the `dispose` candidates' kinds | host if host type and (not confined, or `dispose` is a function); else `none` | ends | layout parts (shared value) |
| extern value / `sendable` handle | own sendable (plain if disposable); **`@Holds`, else arguments** | by parts | `disposalOf` | **arguments** (ignores `@Holds`) | host: arguments are parts | ends | **arguments** |
| extern `shared`/`live` handle | own inert/plain; `@Holds`, else arguments | | `disposalOf` | `live` for a live handle; `dispose` kinds; arguments | `none` unless host and disposable | ends | arguments |
| function | own = `send` slot; holds nothing | `send ≤ inert` gives no, else yes (a variable is yes) | false | none (Rule 2) | `none` with a reason | ends | parameters and result, not pack or mark |
| `any` | `impliedSendability(constraints)` | yes unless the bound makes it inert (not opaque) | requires `dispose` | none (hidden, §9.1) | `none` with a reason | ends | never |
| parameter | bounds (`constraintsOf`) | `depends` (`yes` if disposable) | requires `dispose` | none (transparent) | `none`, bounds only | ends | itself |
| associated `T.X` | bounds of the declaring requirement | `depends` | requires `dispose` | member union's kinds, or the marks its bounds allow | `none` | ends | never |
| field `S["k"]` | entry rules' traits | `depends` | requires `dispose` | **none (bounds ignored; tested)** | `none` | ends | never |
| keys | default `sendable` | no | false | none | `none`, so **never Encodable** (tested) | ends | never |
| mapped | own sendable; named fields and value | by parts | false | named fields and value | `none` | ends | never |
| match (unreduced) | `knownConstraints = []`, so **plain** (tested) | `depends` | false | **union of its cases' kinds** | `none` (tested) | ends | never |
| recursive | unfolded; coinductive `TypeCycle` | by parts | false | walked whole (`TypeCycle` + `nestingBound = 8`) | unfolded; coinductive `#deciding` | continues (by key) | never |
| error | sendable | no | false | none | `none` | ends | never |

Generic arguments:
- **Sendability and relevance** see a nominal type's arguments only through the instantiated `fieldsOf`/`variantsOf`/`sharedValueOf`, and through extern arguments or `@Holds`.
- **Kinds** compose per declaration: `marks` plus `dependent` parts, substituted per instantiation (`composedKindsOf`).
- **JSON** sees arguments only on host values; std containers get their codecs from the `json` module's declared witnesses, e.g. `toJson<K is Stringable, V is Encodable>(self: Map<K, V>)` (`src/stdlib/json/json.ista:125`).

Unions in conformance: a union meets a declared trait through its members when the trait is object safe, or through a function declared for the union whole. It has no associated types (`conformance.ts` `undeclaredWitness` → `throughMembers`). It meets derived traits through their rules.

## 3. Property by property: details beyond the tables

### 3.1 Sendability, Inert, relevance: one property asked five ways [V]

`ownSendability` (`sendability.ts:101`) is the one per-part level. The banner says every reader takes this one answer.

| Reader | How it asks | Called from |
|---|---|---|
| `isSendable` / `isInert` / `isCapturableBy` | every held part `≤ level` (`heldType` stops at the first part above it) | 2 / 1 / 1 non-test sites (`derived-traits.ts:47,52`, `host-boundary.ts:45`, `captured-sends.ts:39`) |
| `capturedSend` | the join over all held parts | `nested-types.ts:128` |
| `relevanceOf` | a three-valued coarsening: `no` iff the level is `≤ inert` | lifetimes and lowering |
| `type-reach.ts` `topHandlesOf` | `ownRelevance` per part, pruning the walk | lifetimes |

- **`isInert(t) ⟺ relevanceOf(t) === 'no'`: verified.** Both reduce to "every part `walkHeld` visits has `isAtMostItself(part, inertSend)`".
  - Where they differ: their caches (a root goal keyed by spelledKey plus host/values, against `lifetime relevance` keyed by typeKey), and `conform`'s `error` guard (`conformance.ts`: `type.kind === 'error'` fails silently, while `isInert(error)` is true).
- **`capturedSend ≤ s ⟺ ∀ isCapturableBy(t, s)`** holds because `sendabilityOrder.join` is a least upper bound, with variables apart from `inert` and joining to `plain` (`mark-orders.ts`). [V]
- **The scout's "inert is a pun" is wrong.** `inert` = not sendable but reaches no disposable itself, which is exactly a confined, non-disposable handle (spec §7.4, "a shared struct that declares no `dispose`… whose parts are all inert").
- **Implication `Sendable ⇒ Inert ⇒ …` is encoded once for bounds** (`constraint-implication.ts` `sendableTraits`, `impliedSendability`). For concrete types it follows from the chain order. Encodable/Decodable ⇒ Sendable at concrete types is a second encoding (`derived-traits.ts` `codecDerivation.lacking`), relaxed at host sites.
  - Bounds ignore `toHost`, which is consistent: an instantiation's goals are asked at body sites (`rootGoalsAt`, `toHost: false`). [V]
- **Emergent invariant: `Sendable ⇒ DataKind<"simple">` at concrete types.** Two independent walks support it: held, which honours `@Holds`, and written, which reads arguments. It holds only because `@Holds` is std-only (`rules/annotations/placements.ts:84`) and stands only on shared handles (`WeakRef`, `Future`, `src/stdlib/prelude/prelude.ista:19,32`), which aren't sendable anyway. [V]
- **Relevance of a function whose `send` is a variable is `yes`** (banner; `ownRelevance`: not ≤ inert, not opaque). Conservative. [V]

### 3.2 Disposability: one property, four answers [V]

| Question | Where | Note |
|---|---|---|
| Is this part itself disposable? | `isDisposable` (`disposable.ts`) | only ever called per held part (`must-use.ts:96`, `sendability.ts:93,102`), never on a whole type, so `false` for a union is correct. The scout's "pun" is wrong |
| Who disposes this nominal type? | `disposalOf` | ADL `callCandidates` filtered to the runtime's extern `dispose`, or a program's `dispose` for an owned (confined, non-std) handle; then the one call that applies, constraints checked (`silentCall`) |
| Does the type meet `Disposable`? | witness search (ordinary trait, `prelude.ista:1171`) | `Disposable` is **not** well-known (no `wellKnown.disposable`); `WeakRef<T is Disposable>` uses this path |
| What kinds does releasing it run? | `disposeKindsOf` | every candidate, constraint-blind (banner: kinds never ask what meets a trait, Rule 4) |

For type parameters and `any`, `isDisposable` matches a required function **by name** (`name.text === disposeFunction`). Tested: under `trait Res { fn dispose(self: Self) }`, `T is Res` is must-use (5025), is not Inert (5101), and meets `Disposable` through its requirement candidates (no diagnostic). The four answers agree on valid programs. They diverge only where `checkDisposeDeclaration` already reports (a `dispose` on a value struct or an unconfined host type).

### 3.3 Data kinds, marks and qualifier parameters [V]

- **Kinds of a value type** (`valueKindsOf`): a distinct list of non-simple marks. `[]` means simple; two entries mean both kinds, refused (`signature-kinds.ts` `heldKindRefusal`, `data-kinds.ts` `checkDeclaredKinds`).
- **"`simpleMark` means four things": partly wrong.** It has one meaning, spec §9.1's "unmarked code handles simple data". Being the bottom of `markOrder` and being kind-less data follow from that meaning. The real issues:
  - (a) Two representations of "holds no kind": `[]` from `valueKindsOf`/`distinctKinds`, and `[simple]` in `lackedKind`/`marksAllowedBy` (`data-kind.ts`: `held.length === 0 ? [simpleMark] : held`).
  - (b) `fieldsKindOf` falls back to `simple` for both kinds, which is error recovery. Its comment says the owner is refused elsewhere.
- **"Unbounded `T` gets three answers": partly wrong.** `valueKindsOf(T) = []` and `lackedKind(T, DataKind<"simple">)` met are the same answer, transparency (§9.2). `mayBeOfKind(T) = true` answers a different question, the kind after instantiation (§9.1, default-typed fields). Tested: `T` meets `DataKind<"simple">` and `DataKind<"live" | "simple">`, and fails `DataKind<"live">`.
- **`boundKindsOf` and `mayBeOfKind` repeat one branch** (`data-kind.ts:33-56`): the member union's kinds, else `marksAllowedBy(knownConstraints)`.
  - They differ only in the `undefined` answer (`[]` against `true`) and in whether a non-associated type's member union is read.
  - One function returning `Type[] | 'unknown'` would express both.
- **The kinds walk needs its own termination.** It reads *written* field types (`resolveType` + `substitute`), bypassing `fieldsOf`, whose layout cuts growing fields to the error type (`rules/expansion/types.ts` banner). So `value-kinds.ts` adds `nestingBound = 8` per declaration (:209).
  - The held walk relies on the expansion cut instead.
  - Two termination mechanisms for one "what a value holds". The banner gives the reason: a default may be unchecked yet.
- **`markOrder` and `sendabilityOrder` differ by design.** `Mark` is a partial order without a top, so its `join` gives `undefined` for `live`+`ista`. `Sendability` is a chain with top `plain`. `settlesLeast` is true for marks (Rule 3) and false for sendability (`mark-orders.ts`). Not a defect.
- **Mark comparison: one order, three spellings.**
  - `kindAdmits` = `markOrder.below`;
  - `heldKindRefusal` uses `sameType(first, own)`, which is equivalent because `first` is never simple after `distinctKinds`;
  - `call-kinds.ts` joins with `markOrder.join`.

  `sameMark` exists for layering: `type/` can't import `identity/` (its banner says so). Calling these "three equivalences" overstates it.
- **Duplicated mark knowledge.**
  - `qualifiers.ts:21` redeclares `const marks = ['simple', ...persistences]`, which `src/foundation/language/well-known/index.ts:159` exports.
  - "Is this member union all marks?" is classified twice: `qualifierParameterOf` for type parameters, and `function-kinds.ts:186` `isBoundTo` for associated types.

### 3.4 JSON, boundary encodability [V]

- `#form` decides a form per spelled type. `derivedOf` decides each part through `witnessesFor` (a root goal per part), under `#deciding`, which treats the type being decided as met.
- **Polarity: the scout is wrong.** `walkHeld`'s `onCycle = false` means "no offending part below". `derivedOf`'s `onCycle = undefined` means "nothing missing". Both assume the property holds on a cycle (greatest fixpoint), encoded differently.
  - What differs is scope: the held walk's guard dies with the walk, while `#deciding` spans nested root-goal entries. That is the bug in §0.1.
- **`reason: undefined` against `reason: string`** is "ask witnesses or bounds" against "can never derive one". Two meanings on one `none` variant, as the scout said, so that claim stands.
- **Host sites** (`hostSite`, `host-boundary.ts:72`, `json-forms.ts:173`): the only site parameter a search depends on. It is in the root key, `host ` (`root-goals.ts:118`).
  - `host-boundary.ts:45` asks `isSendable` again, directly, for extern constants: they must hold no resource.
- **Map keys in JSON**: required through a declared witness's constraint (`json.ista:125`), not by a property of `Map<K, V>`.

### 3.5 Conformance, and constraints users can write [V]

`conform` (`conformance.ts`) consults the `derivationOf` table first, then associated types (`associatedShortfall`), required fields (`fieldGetters`) and required functions (`functionWitnesses`). It has two fixpoint semantics:
- **trait goals** in a search are inductive. They repeat until `maximumDepth = 16` (`witness-outcomes.ts:30`) and then fail as `endless`, a reported error;
- **struct-constraint and union-member goals** are coinductive hypotheses with Tarjan-lowlink retraction (`SearchGoals.shortfall`, `#end`).

| Writable as | Example | Checked by | Open argument |
|---|---|---|---|
| Sendable | `T is Sendable` | derived: `isSendable` | `impliedSendability(knownConstraints)` |
| Inert | `T is Inert` | derived: `isInert` | same |
| Data kind | `T is DataKind<K>`, `type D is DataKind<…>` | derived: `lackedKind` | `marksAllowedBy`, else `valueKindsOf` |
| Encodable/Decodable | `T is Encodable` | derived codec or declared witness; implies Sendable unless at a host site | requirement candidates of the bound |
| Disposable | `T is Disposable` | ordinary witness search | requirement candidates |
| Member | `T in U`, `M in Mark`, `K in Persistence`, `S in Sendability`, `type Mode in …` | `isOneMember` (`standsForMember`, `boundShortfall`) | `memberUnionOf(T)` ⊆ `U` |
| Struct constraint | `T is struct { f: X, [_] is C }` | `structShortfall`, `opaqueShortfall`/`entailed` for opaque types | entailment by its own struct constraints |
| Associated bound | `type X is C` | `boundShortfall` | bounds substituted |
| `any` | `any(A & B)` | `meetsAny` (variance-aware) or `absorbs` (exact); object safety | by constraints |
| Function qualifiers | `sendable fn`, `inert fn`, `live fn`, `M fn` | fitting by `markOrder`/`sendabilityOrder` (`fitting/fit/parts.ts:136-137`) | variables per order |
| Handle identity | `extern shared/sendable/live struct` | read off the declaration (`handles.ts`) | n/a |
| Variance (extern values) | `gives`/`takes` | `types/variance` | n/a |
| `@Holds`, `@Keeps` | std externs only | `rules/lifetimes/externs.ts` | n/a |
| Not writable | equality, map key, finiteness, parametricity, must-use, relevance, handle reach | — | — |

- **Bound triples are judged twice.** `boundWitnesses` (`parameter-bounds.ts`) judges member union, then structs, then traits. `boundShortfall` (`shortfalls.ts:103`) judges member union, then traits, then structs.
  - The scout's "boundShortfall re-implements `isOneMember` inline" is wrong: it calls `isOneMember` (:120).
- **`constraintsImply` and conformance on open types agree.** Both read the same `impliedSendability` and `marksAllowedBy`. `constraintsImply` is called only by `rulesImply` (`known-constraints.ts:385`).
- **`knownConstraints` leaves several forms empty** (`known-constraints.ts:67`): `match`, `keys`, `mapped`, and a trait's own `Self`. For `Self` only `constraintsDeclaring` special-cases it, so `Self` is `plain` and not disposable. That is harmless, since trait members have no bodies (§8.2). [I]
- **`associatedMemberUnion` hand-rolls a union meet** (`member-bounds.ts:18`: `membersOf(first).filter(... hasMember ...)`, then `unionOf`). It is an algebra operation living outside `types/unions/`.

### 3.6 Equality and map keys [V]

- **"No equatable/map-key property": verified.** `==` is total (spec §10.2: "work on every type and can't be overloaded"). Any type can be a map key, `any` included (§8.3); `Map<K, gives V>` puts no bound on `K` (`src/stdlib/prelude/prelude.ista:17`).
- Runtime `==` and hashing are written once for both representations (`src/foundation/language/values.ts`), shared by the runtime and `surface/constant-form.ts`.
- What the checker has instead is relations, which matter to the algebra: `comparable(first, second)` (fit either way, or literals of one base) and `decidedEquality` (literal-set disjointness decides a comparison: `equality.ts:122`).

### 3.7 Handle reach, finiteness, parametricity [V]

- **Handle reach** is a may/must interval: one function under two policies (`Unknown = 'anything' | 'nothing'`), kept in two tables. `cycleRelevance` reads both. Of the per-type properties, it is the only one carrying both bounds.
  - Relevance carries a three-valued answer instead. Everything else picks a side.
- **Finiteness** is by-value containment, keyed by declaration (arguments may grow), and a different relation from "holds". It also differs in where the chain ends: union, enum, extern, shared, `any` and opaque types end it.
- **Parametricity**: `layoutParts` (`opaque-types.ts:86`) repeats `heldPartsOf`'s nominal branch, except that an extern is read by its arguments, not `@Holds`. Its `default: return false` gives "never opaque" for union, `any`, computed and recursive types, which is the documented conservative answer.

### 3.8 After the checker [V]

`src/definition/tables/types.ts:181` `reachesDisposable` recomputes "may reach a disposable" over Definition types. There `function` is always `true`, while the checker says `no` for `inert fn` and `sendable fn`. It is conservative (counts more holders), and it is a second computation of the same property.

## 4. Cycle and termination mechanisms (the scout's "eight", corrected) [V]

| Mechanism | Semantics | Users |
|---|---|---|
| `TypeCycle` path set (`properties/type-cycle.ts`) | coinductive; the caller encodes "holds" | `walkHeld`; `writtenTypesOf`; `JsonForms.#deciding` (spans root entries: **leaks**, §0.1) |
| Visited sets of its own | reachability, not a path | `finiteness.ts` (declaration or key); `type-reach.ts` `topHandlesOf`/`innerOf`; `opaque-types.ts` `laidOut` (path); `UsageWalk.#walked` |
| Entries' SCC stand-in (`src/foundation/structures/entries/index.ts` banner: every member answers the stand-in) | fixed answer | kinds tables (`[]`), opaque parameters (all concrete), absorbed members (`false`), associated types (`errorType`), lifetimes |
| `SearchGoals` hypotheses with lowlink retraction | coinductive, retracted on failure | struct-constraint and union-member goals |
| Trait goals in a search | inductive, depth 16, then `endless` (an error) | witness search |
| Root goal reached while running | searched afresh outside its entry (`root-goals.ts:119`) | root trait and struct goals |
| Inference depth (`types/inference/bounds.ts:80`) | optimistic: `true` unchecked, left to settling | relating bounds |
| `nestingBound = 8` per declaration | cut | kinds walk over written types |
| Variance SCC fixpoint | least fixpoint over a lattice | `variances` |

- **"maximumDepth defined twice": verified, but not one piece of knowledge.** The two constants bound different recursions with opposite failure answers: pessimistic for witnesses, optimistic for inference.
- The scout's list wrongly includes recursive-term minimization (identity representation) and the expansion cut (a check whose layout cut other walks rely on). It misses the inductive/coinductive split inside conformance, root re-entry, and the optimistic inference bound.
- The kinds stand-in `[]` would be optimistic ("simple") if a cycle were reached. `passesArgumentsThrough`'s banner argues none is reached while kinds compose. [I]

## 5. Walkers over "what a value holds" (the scout's "nine", corrected) [V]

Seven real walkers:

1. `held.ts` `heldPartsOf`/`walkHeld`, used by sendability, inert, relevance, `capturedSend`, must-use, and `surface/reach.ts` (:105, :147).
2. `value-kinds.ts` `writtenPartsOf`/`writtenTypesOf`.
3. `opaque-types.ts` `layoutParts`/`opaquelyNamed`.
4. `finiteness.ts` `holds`.
5. `type-reach.ts` `topHandlesOf`/`innerOf`, over `heldPartsOf`.
6. `json-forms.ts` `partsOf(form)`, which recurses through conformance.
7. `src/definition/tables/types.ts` `reachesDisposable`.

`typeChildren` is the structural order for substitution and keys (it includes function `mark`/`send` and constraint arguments, not values held). `usage-walk.ts` (variance positions) and `rules/expansion/edges.ts` (declaration graph) are not value walkers either. The scout counted those three and missed walker 7 and `surface/reach.ts`.

Could share one traversal:
- **1, 2 and 3** share the nominal-declaration branch and differ in three switches only:
  - an extern by `@Holds` or by its arguments;
  - a `match` as nothing or as its cases;
  - struct fields as instantiated `fieldsOf` or as written types.

  A one-level "parts" function taking that policy would serve all three (`layoutParts` equals `heldPartsOf` but for externs).
- **5** is a held walk that stops descending at handles; a visitor on `walkHeld` with a "don't descend" result would serve it.

Genuinely different:
- **4**: containment by value, ends at unions, enums and handles, and is keyed by declaration.
- **6**: field annotations and literal bases; each part goes through its own codec, which may be declared.
- **7**: the post-lowering representation.

## 6. One property asked several ways (summary)

1. Sendability level: `isSendable`, `isInert`, `isCapturableBy`, `capturedSend`, `relevanceOf`, and `ownRelevance` inside type-reach (§3.1).
2. Disposability: `isDisposable`, `disposalOf`, `Disposable` conformance, `disposeKindsOf` (§3.2).
3. Data kind: `valueKindsOf`, `lackedKind`, `boundKindsOf`, `mayBeOfKind`, `marksAllowedBy`. These diverge on `S["k"]`, tested (§0.4).
4. Encodability: `#form` and `derivedOf`, declared witnesses, host crossing (`toHost`).
5. "Reaches a disposable": checker relevance, and Definition `reachesDisposable`.
6. Handle reach: one function, policies `anything` and `nothing`.
7. Mark admission: `kindAdmits`, `heldKindRefusal`, `markOrder.join` in call-kinds.
8. Mark-union classification: `qualifierParameterOf` and `isBoundTo`.
9. Bound triple: `boundWitnesses` and `boundShortfall`.

## 7. Scout claims: scorecard

| Claim | Verdict |
|---|---|
| No equatable/map-key property | verified (§3.6) |
| `isInert` ≡ `relevanceOf === 'no'` | verified (§3.1) |
| `simpleMark` means four things | partly wrong: one meaning, two representations, one error fallback (§3.3) |
| Unbounded `T` gets three answers (kinds) | partly wrong: two questions, tested (§3.3) |
| Nine walkers | wrong count: 7 value walkers; 3 listed aren't, 2 missed (§5) |
| Eight cycle mechanisms | partly wrong: mis-scoped list, misses three, misses the leak (§4) |
| `maximumDepth` defined twice | verified, but not duplicated knowledge (§4) |
| `meetingKey` omits `toHost`/`onValues` | omission verified; bug refuted, no reachable input (§0.2) |
| `TypeCycle` polarities inverse (json against sendability) | wrong: same polarity, different scope (§3.4) |
| `inert` is a pun for confined handles | wrong (§3.1) |
| `isDisposable(union) = false` is a pun | wrong: an own-part predicate (§3.2) |
| `boundShortfall` re-implements `isOneMember` | wrong: calls it (§3.5) |
| known-constraints banner says "computed types meet what their parts meet" | not found (no such text) |
| finiteness uses the global `typeKeys` (DIFF) | cosmetic: `program-checker.ts:141` is the same object |
| Disposable decided by member name `dispose` | verified, tested (§3.2) |
| Unreduced `match` treated three ways | verified, and extended with tests (§0.3) |
| `memberUnionOf` intersection by hand | verified (§3.5) |
| Uncached sendability at host-boundary and captured-sends | verified |
| JSON `reason: undefined` is a pun | verified |
