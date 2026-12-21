---
description: Pick/Omit/projection: spec rules, checker seams (key-types, mapped-fields, differenceOf, comprehensions), in-memory probes and what's missing for generic code — read before planning key-set parameters
status: active
last_updated: 2026-12-21
tags: [research]
---

I didn't create any files. This session runs read-only, so `/Users/arash/Projects/istalang/.work/orm-foundations/docs/work/orm-foundations/research/pick-omit.md` and the scratchpad `.ista` files don't exist. Every probe was run in memory instead, through the repo's own test kit (`diagnosedMain` in `src/compiler/checker/check.test-kit.ts`, and `programEnding` in `test/main-runs.test-kit.ts` for actual runs), with `node --import ./scripts/ista-text-hook.ts`. The worktree has no `dist` (so no built `ista`) and no `node_modules` of its own; it resolves the parent repo's. The full report is below, ready to paste into that file.

**Short answer:**
- **Concrete row types:** Pick, Omit and projection already work.
- **Generic code:** projection and Omit work only when every key involved is a literal the shape condition names. Pick over a caller-chosen key set does not work.
- **Naming:** `select` and `drop` are reserved words in Istalang, so the ORM can't use either as a function name.

---
```markdown
---
description: research for Pick/Omit/projection toward a typed ORM — spec rules, checker seams, in-memory probes and what's missing for generic code
status: draft
tags: [research, orm, mapped-types]
---

# Pick, Omit and projection: research

## Brief
- Concrete struct S: Pick `{ [F in "a" | "b"]: S[F] }`, Omit `{ [F in keyof(S) - "id"]: S[F] }` and projection `struct{for K in keyof(P): [K]: wide[K]}` all check, and the generic ones run.
- Generic R with a shape condition:
  - Works: Omit and Pick whose literals are all named by R's shape (`R: { id: Int, [_]: C }`). This covers the rest pattern, the mapped type over `keyof(R) - "id"`, and projection by `struct{for K in keyof(NoId<R>): [K]: r[K]}`.
  - Fails: a literal the shape doesn't name (5162), and every key set given by a type parameter (5162, 5135, 5161).
- Pick<R, K> with K a caller-chosen *set* of keys has no form today:
  - A member parameter `K in keyof(R)` is exactly one key (§8.1), and a mapped entry over it is error 5135.
  - A plain `K: keyof(R)` is neither a mapped key set (5162) nor an index key (5161).
- Annotations (`JsonName`) are dropped by projection, which is confirmed at run time. A nominal struct with annotations doesn't convert to an anonymous struct, and the error doesn't say why.
- `select` and `drop` are keywords (`src/compiler/syntax/tokens/words/keywords.ts:20,29`).

## 1. Spec
- **§5.2 mapped struct types** (`docs/spec/05-declarations/02-structs.md:76`): "a field of type `T` for each String literal of the union after `in` that no named entry in its braces names … One mapped entry at most … `S` is a struct type or a type parameter with a shape condition … take no defaults or annotations from `S`." The `in` operand is any union of String literals, so Pick over literals is in the spec.
- **§5.2 key types** (`:78`): "`keyof(S)` … Over a type parameter with a shape condition it is opaque, holding the literals of the fields the shape names. `S[K]` … for a union of keys, the union of their types … a member type parameter `K in keyof(S)`, `S[K]` is that one field's type."
- **§8.1 member parameters** (`docs/spec/08-generics-and-traits/01-generics.md:60`): "`<S in U>` stands for exactly one member of the union `U`, never several … and so is a mapped entry over one … `{ [P in K]: Int }` … for `K in "a" | "b"`, reported at `K`". This rule rules out Pick<R, K> with K a member parameter.
- **§4.2 difference** (`docs/spec/04-types/02-unions.md:15`): `A - P`, where P is "a literal, `None`, a type name as a type pattern writes it, an `any(X)`, and tuples and unions of these". `keyof(R) - "id"` is therefore legal. `keyof(R) - keyof(P)` is not, because `KeyofType: refused` in `src/compiler/checker/types/written/patterns/pattern-forms.ts`. On whether a difference can serve as a mapped key set, the spec says only that "a difference restricts the keys available from its left operand" (`02-structs.md:34`).
- **§11.3 rest** (`docs/spec/11-control-flow-and-patterns/03-patterns.md:21`): the type of `...rest` "is the mapped struct type `{ [F in K]: S[F] }`, `K` being the keys of the matched struct `S` but those the pattern names … for a type parameter … an opaque struct meeting that shape without the entries the pattern names". This is Omit in pattern form.
- **§10.5 comprehension** (`docs/spec/10-expressions-and-operators/05-comprehensions.md:36,39`):
  - The type is the expected one, "which must have exactly the named fields and `x`'s"; "there is no `if` clause and no spread". So there is no key filter.
  - `struct{for K in keyof(S): [K]: expr}` "builds a struct from its type alone".
- **§11.2** (`docs/spec/11-control-flow-and-patterns/02-field-loops.md`): the header takes `keyof(S)` only, not an arbitrary union.
- **§5.2 nominal to anonymous** (`02-structs.md:74`): fits "when its fields … are that anonymous struct, and none of its fields is annotated". The fields must match exactly, so a wider struct is error 5882.
- **§21 future work**: lists "Filtering, renaming or making fields optional per field … carrying field annotations", "Projection by copy (§8.5)" and "Key filters".

## 2. Checker
- **Written mapped type:** `structWritten` and `mappedKeysWritten` in `src/compiler/checker/types/written/keys/key-types.ts`.
  - The keys come from the condition's `memberUnionOf`.
  - `isKey` accepts a string literal, `keys` (KeysType), `Never`, or anything `unionStoodFor` (a member parameter). Anything else is reported as `mappedKeysNotNames` (5162).
  - The value is resolved once with `keyParameter(parameter, keys)`, then built through `typeRules.mappedType`.
- **Representation:** `MappedType` and `KeysType { of, without: string[] }` in `src/compiler/checker/types/type/computed/computed-types.ts`. KeysType already *is* "keyof(S) minus literal names". Its printed text is `keyof(S) - "x"` (`record-rows.test.ts:114-118`).
- **Reduction:** `mappedTypeOf` and `mappedFields` in `src/compiler/checker/types/traits/fields/mapped-fields.ts`. These use `partitionKeys`, `withoutKeys`, `isKeyWithin` and `rowKeys` from `struct-keys.ts`. Once every key is a literal, the result is an `anonymousStructType`.
- **Annotations:** the only field metadata `declaredRead` carries is `declared`, the navigation/rename link. No annotations are carried.
- **Difference:** `differenceOf` (`src/compiler/checker/types/algebra/index.ts:265`) knows nothing about `keys`.
  - When the shape names "id", `keyof(R) = "id" | KeysType`, and the union distribution drops the literal. The leftover KeysType is a valid key set, which is why G1 and G13 pass.
  - When "id" isn't named, the result is `{kind:'difference', of: KeysType, minus: "id"}`. `isKey` rejects that, so G12 gets 5162. Its message prints `keyof(R) - "id"`, the same text as a valid KeysType.
  - `keyof(R) - K`: `KeysType.without` holds only strings, so there is no representation for it.
- **Comprehension:** `src/compiler/checker/constructs/expressions/structs/struct-comprehensions.ts`. Each pass's field must exist in the target (`unknownField`), and a pass over unknown fields needs an expected opaque type (`comprehendedFieldsUnknown`, 5167). The fields must match exactly (5168), and there is no filter.

## 3. Probes

`R = struct Row { id: Int, name: String, email: String }`. Code 5001 "Expected Int" errors are a deliberate trick to print a type.

| Probe | Source (abridged) | Output |
|---|---|---|
| P1 | `type P = { [F in "id" \| "name"]: Row[F] }` | ok; K1: `struct{id: 1}` → 5014 "P needs a value for 'name'" |
| P2 | `type O = { [F in keyof(Row) - "id"]: Row[F] }` | ok; K2 with `id` → 5013 "struct has no field 'id'" |
| P2b | `k: keyof(Row) - "id"` | 5001 "found "email" \| "name"" |
| P3 | `type Pick<R: {}, K: keyof(R)> = { [F in K]: R[F] }` | 5162 "…which K isn't a union of" |
| P3b | same, `K in keyof(R)` | 5135 "'F' stands for one member of a union, and a member parameter is one type already…" |
| P4 | `type Omit<R: {}, K: keyof(R)> = { [F in keyof(R) - K]: R[F] }` | 5162 at `keyof(R) - K` |
| P5 | `fn project(r: Row) -> P: struct{for K in keyof(P): [K]: r[K]}` | 0 diagnostics |
| P5b | `struct{for k, v in ...r: [k]: v}` → P | 5013 "struct has no field 'email'" |
| P6 | `fn f(r: Row) -> { id: Int, name: String }: r` | 5882 "…has more fields, and a struct type takes exactly its fields…" |
| P6b | Row → its exact anonymous struct | ok |
| P7 | `const Row{id, ...rest} = r` | rest: `{ email: String, name: String }` |
| K3 | Row with `@JsonName{"user_id"} id` → `{ id, name }` | 5001 "Expected { id: Int, name: String }, found Row." (no reason given); projection by comprehension: ok |
| G1 | `fn omitId<R: { id: Int, [_]: Encodable }>(r: R) -> { [F in keyof(R) - "id"]: R[F] }: const struct{id, ...rest} = r; rest` | 0 diagnostics |
| G1c | same return type, body `struct{for k, v in ...r: [k]: v}` | 5168 "…aren't exactly { [F in keyof(R) - "id"]: R[F] }'s" |
| G2 | `fn project<R: {[_]: Encodable}, P: {[_]: Encodable}>(r: R) -> P: struct{for K in keyof(P): [K]: r[K]}` | 5001 "Expected keyof(R), found K" |
| G3/G3b | `R: { id: Int, name: String }` / `R: extends P` → concrete P via `keyof(P)` | 0 diagnostics; called with Row: ok |
| G7 | `P: {...}, R: extends P` | 5830 "'extends' takes a trait, a shape or a struct type, and P is none" |
| G4 | `fn pick<R, K in keyof(R)>(r: R, key: K) -> { [F in K]: R[F] }` | 5135, plus 5167 for the body |
| G4b | `fn get<R, K in keyof(R)>(r: R, key: K) -> R[K]: r[key]`; `get(r, "name")` | ok |
| G5 | `fn query<R, K in keyof(R)>(t: Table<R>, ...keys: Array<K>) -> Array<R[K]>`; `query(t, "id", "name")` | 5100 "Can't infer 'K'" |
| Q1 | `query<Row, "id" \| "name">(…)` | 5891 "'K' stands for one member of keyof(Row)… is several…" |
| Q3 | `K: keyof(R)` with `R[K]` | 5161 "K is no key of R" |
| G6 | Partial: `{ [F in keyof(R)]: R[F]? }` via `struct{for k, v in ...r: [k]: v}` | ok |
| G8 | `K: keyof(R)`, `{ [F in K]: R[F] }` | 5162 + 5167 |
| G10/G14 | `R: { id: Int, name: String, [_]: Encodable }` → `{ [F in "id" \| "name"]: R[F] }` via `struct{for K in keyof(IdName<R>): [K]: r[K]}` | ok |
| G11 | `type NoId<R: { id: Int, [_]: Encodable }> = { [F in keyof(R) - "id"]: R[F] }`; `strip(r) -> NoId<R>: struct{for K in keyof(NoId<R>): [K]: r[K]}` | ok; called with Row: `NoId<Row>` |
| G12 | same with `R: { [_]: Encodable }` (id not named) | 5162 "…which keyof(R) - "id" isn't a union of" (twice) |
| G13 | Omit of two named keys through the rest pattern | ok |
| G15 | `keyof(R) - keyof(P)` | 5140 "A test can't tell these values apart…" (twice) |
| G16 | `stringify(rest)` where rest comes from a generic rest pattern | ok (Encodable) |
| G17 | `R: { id: Int, … }`, `stringify({ [F in "id"]: R[F] })` | 5101 "doesn't satisfy Encodable: it needs every value inside it to be sendable" |
| Q4/Q5 | same with `id: exactly Int` / `id: Encodable` | ok |
| G18 | `K in keyof(R)`, `{ [F in keyof(R) - K]: R[F] }` | 5162 |

Program runs (through `programEnding`):
- `strip(r)`, `proj(r)`, rest + `stringify`, with `Row{id:1,name:"a",email:"e"}` → `{"email":"e","name":"a"} | {"id":1,"name":"a"} | {"email":"e","name":"a"}`
- A1, `Row{ id, @JsonName{"e_mail"} email }`, projected → `{"e_mail":"e","id":1} | {"email":"e"}`. The annotation is lost.

## 4. Missing for `fn query<R: {[_]: Encodable}, K …>(t: Table<R>, ...keys: K) -> Array<Pick<R, K>>`
1. **A key-set type parameter.** Something like `K: keyof(R)` (within) that means a sub-union of keys rather than one member.
   - It must be accepted by `isKey` (`key-types.ts`) and by `S[K]` (`fieldType`/5161).
   - Its mapped type `{ [F in K]: R[F] }` stays opaque until K is known.
   - Its comprehension needs a header over K, or `keyof(Pick<R, K>)`.
   - Inference must take a union from several literal arguments (G5/Q1).
   - This is a spec change to §8.1/§5.2. Today the only "set" form is a member parameter, which is one key.
2. **Omit by an unnamed literal** (G12). `differenceOf` on a `keys` member minus String literals should reduce to `keysOf(of, [...without, ...names])`. `withoutKeys` already does exactly this. This is the smallest fix and is self-contained.
3. **Omit by a type parameter** (`keyof(R) - K`). This needs `KeysType.without` to hold types, not just strings.
4. **Projection to a type-parameter target** (G2/G7). There is no way to state that P's keys are within R's: `R: extends P` with P a type parameter is 5830. Alternatively, key-set parameters (1) make `Pick<R, K>` the target, which is enough for the ORM.
5. **Annotations / JSON names:** they aren't carried into mapped types or comprehensions (§21 future work), so a projected row encodes under the Istalang field names. That matters if the ORM maps columns through `JsonName`.
6. **Naming:** `select`/`drop` are keywords. Use `query`/`pick`/`strip` or similar.

## Quality notes
- **Two forms of one concept.** `keyof(S) - "x"` is both KeysType's *printed* text and a written difference, and the written one isn't normalized to KeysType (`algebra/index.ts:265` vs `struct-keys.ts withoutKeys`). As a result, the 5162 message rejects a spelling the checker prints for a valid type. The missing seam is a `keys`-aware step in `differenceOf`.
- **5891 wording** reads garbled: "'K: keyof(Row), "id" | "name"' takes a union of its members".
- **K3:** the nominal→anonymous failure caused by annotations gives a bare 5001 with no reason, while P6 (more fields) gets the explanatory 5882.
- **G17:** a field named by a shape as `id: Int` (within) isn't treated as sendable/Encodable through `R["id"]`, though every type within `Int` is. Likely a gap in the sendability derivation (`traits/derived/sendability.ts`). Not verified in code.
- **Duplicate diagnostics:** G12 and G15 report the same diagnostic twice for one written type, probably because the return type is resolved twice (signature plus body expectation).
```