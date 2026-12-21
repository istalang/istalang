---
description: final state of orm-foundations — field annotations in the program interface, key-set type parameters (Pick/Omit), calls of pure functions in top-level constants; read before implementing or examining any phase
status: active
last_updated: 2026-12-21
tags: [orm, interface, mapped-types, constants]
---

# orm-foundations: design

Three independent features a typed ORM for hosted-app needs. Evidence: `research/*.md`.
Decisions marked **(D#)** are the recommended defaults awaiting the human (plan.md).

## 1. Field annotations in the program interface (§17.3, §5.5)

`ista build --interface` writes a top-level `annotations` map beside `types`, so a host-side
migrator reads `@PrimaryKey`, `@Unique`, `@References<User>`, `@RenamedFrom{"old"}` off a row type.

```json
"annotations": {
  "/pkg/main.User": {
    "declaration": [ { "type": …, "schema": …, "value": … } ],
    "fields": { "user_id": [ … ] },
    "variants": { "Rejected": { "fields": { "by": [ … ] } } }
  }
}
```

- **Keyed by declaration** (`KeyType` name, no arguments): a field's annotations have one value
  across instances (§5.5). A struct declaration's may name `T`: written with `T` as a `parameter`
  KeyType, once per declaration. **(D8)**
- **Which declarations:** every struct and enum `types` (read or write) mentions; one with no
  annotation is absent. Fields keyed by **JSON key** (lines up with `properties`); a `@JsonSkip`
  field by its name, since it has no key — an ORM may still want it.
- Each annotation stays `{type, schema, value}` as externs' are; its type's schema lands in
  `types.write`.
- A function inside a field annotation must be a listed start, else a build problem (the extern rule).
- **One seam for described annotations** used by externs, constants and declarations — no third copy
  of `annotationsOf`/`describedBy`/`filledValue`. The leaves program's anchor is widened so an
  interface whose only annotations are on fields still fills its leaves.
- `JsonField` keeps its `FieldMember`, so `json-schemas.ts` reaches a field's annotations.
- Enum variants themselves stay unannotatable (no language change). Format version stays 1
  (precedent: no released instances).

## 2. Key-set type parameters: Pick, Omit, projection (§8.1, §5.2, §4.2, §10.5)

A within-condition over keys, `K: keyof(R)`, already means "a member of keyof(R) or a union of them"
(§8.5). It becomes a **key set** everywhere a key union is accepted. No new syntax. **(D5)**

```ista
fn pick<R: { [_]: Encodable }, K: keyof(R)>(r: R, ...keys: Array<K>) -> Pick<R, K>:
    struct{for F in keyof(Pick<R, K>): [F]: r[F]}

const row = pick(user, "id", "name")       # K = "id" | "name"; row: { id: Int, name: String }
type NoId<R: { [_]: Encodable }> = Omit<R, "id">   # "id" need not be named by R's shape
```

- `{ [F in K]: R[F] }` with `K: keyof(R)` is a mapped type, opaque until K is known; `R[K]` is the
  union of K's fields' types (opaque).
- `keyof(R) - K` and `keyof(R) - "x"` normalize to the keys representation (`KeysType.without`
  holds key types, not only strings), in `differenceOf`, one home: the printed and written forms of
  "keys of R but x" become one.
- **Inference:** a key-set parameter given several literal arguments settles to their union
  (`pick(user, "id", "name")`), as TypeScript infers `K extends keyof T`.
- Prelude declares `type Pick<S, K: keyof(S)> = { [F in K]: S[F] }` and
  `type Omit<S, K: keyof(S)> = { [F in keyof(S) - K]: S[F] }` — TypeScript's names. **(D6)**
- Projection stays a struct comprehension; no new conversion. Field annotations and `JsonName` are
  not carried into a mapped type (still §21). **(D7)**
- `select`/`drop` are keywords; the ORM names its functions otherwise (not this task's concern).

## 3. Calls of pure functions in top-level constants (§5.1, §5.5, §13.2, §17.3)

A top-level constant may call an unmarked function, generic ones included:
`const users = tableOf<User>("users", indexes: [["email"]])`, `const rules = rules<Leave>()`.

- **Computed at build time, through the normal pipeline** (IR first, no interpreter): after
  checking, lowering lowers each called instance into a side program (the interface leaves program
  is the precedent), runs it with the in-process backend, and turns its `Value` back into a
  `ConstantForm`; the constant is then an ordinary compile-time value — lowered as today, no
  run-time initialization, snapshots unaffected. **(D1)**
- **The evaluator is a seam** (`ConstantEvaluator`) passed into `compile` at composition roots
  (cli, tests, hosted-app build); the compiler layer never imports runtime. Without one (LSP,
  `package.ista` reading) a constant's call is typed but not evaluated: hover shows its text,
  a manifest's call is an error. **(D4)**
- **Purity is enforced at evaluation:** the run binds only deterministic natives; a host extern,
  the clock, random, `runtime.id`/`version`, `log` and zone data refuse, and the refusal, a panic
  or an exhausted fuel budget is a build error at the call naming what it reached. **(D2)**
- The checker still refuses a call whose result can't be a compile-time value: a handle (shared
  struct), a future, a live or ista value, a non-capture-free closure.
- Cycles: a constant whose call reaches itself is 5027, as today.
- **Annotations stay call-free** in this task (the checker reads several mid-check). **(D3)**
- Struct comprehensions in compile-time constants (§21) come along when they fall out of the same
  evaluator; otherwise they stay future work.
