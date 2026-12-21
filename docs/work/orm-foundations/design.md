---
description: final state of orm-foundations — key-set type parameters (Pick/Omit), calls of pure functions in top-level constants; read before implementing or examining any phase
status: active
last_updated: 2026-12-21
tags: [orm, interface, mapped-types, constants]
---

# orm-foundations: design

Two independent features a typed ORM for hosted-app needs. Evidence: `research/*.md`.
Decisions marked **(D#)** are the human's (2026-12-21), listed at the end. Field annotations in the program interface went to veto's annotations work.

## 1. Key-set type parameters: Pick, Omit, projection (§8.1, §5.2, §4.2, §10.5)

A within-condition over keys, `K: keyof(R)` (bare `:` on a type is `within`, §8.5), already means "a member of keyof(R) or a union of them"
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

## 2. Calls of pure functions in top-level constants (§5.1, §5.5, §13.2, §17.3)

A top-level constant may call an unmarked function, generic ones included:
`const users = tableOf<User>("users", indexes: [["email"]])`, `const rules = rules<Leave>()`.

- **Computed at build time, through a side program** (§ Side programs below): after checking,
  the called instances are run once, and each result `Value` is turned back into a `ConstantForm`;
  the constant is then an ordinary compile-time value — lowered as today, no run-time
  initialization, snapshots unaffected. **(D1)**
- Without an evaluator (LSP, `package.ista` reading) a constant's call is typed but not evaluated:
  hover shows its text, a manifest's call is an error. **(D4)**
- **Purity is enforced at evaluation:** the side program's natives policy refuses the natives with
  side effects or fresh values: the clock, randomness (`random`, `uuid`, `runtime.id`) and `log`;
  host externs have no host at build time and refuse too. Determinism is required across
  consecutive builds in one environment, not across environments: zone data, `runtime.version`
  and the like are allowed, and libraries may rely on them. A refusal, a panic (`todo()` included) or running out of fuel is a build error at the
  call, with the message and trace; constants reading a failed one report nothing more. **(D2)**
- **Non-termination is the existing fuel budget** (§14 *Budgets*, `run/executions/fuel.ts`): the
  same deterministic, backend-independent counter a host already sets per step at run time. A side
  program runs under a `Budget` its caller gives; the build's default is a constant of the
  evaluator, overridable by a build option. No second mechanism. **(D9)**
- The checker still refuses a call whose result can't be a compile-time value: a handle (shared
  struct), a future, a live or ista value, a non-capture-free closure.
- Cycles: a constant whose call reaches itself is 5027, as today.
- **Annotations stay call-free** in this task (the checker reads several mid-check). **(D3)**
- Struct comprehensions in compile-time constants (§21) come along when they fall out of the same
  evaluator; otherwise they stay future work.

## 3. Side programs: running compiled code at build time

One generic unit runs code at build time; constant evaluation is its first new user, the interface's
leaves program (`--interface`/`--const` export) its existing one, moved onto it, and later
compile-time features (macros) its next. No second way to run code at build time.

- **Request** (compiler layer, `compiler/side-programs/`): a set of closed function instances to
  run, each with its arguments as compile-time values. Lowering builds one side Definition holding
  them and what they reach, beside the program, never into it.
- **Runner seam** (`SideProgramRunner`, an interface the compiler owns): runs a side Definition's
  entries and returns, per entry, its `Value` or its failure (panic message and trace, refusal,
  fuel). Implemented once over the in-process backend (`runtime/`), injected at composition roots
  (cli, test kits, hosted-app build); the compiler never imports runtime.
- **Policy** given per request: the natives allowed (a flag on each native in the natives table,
  its one home, marking the clock, randomness and logging as effects) and the `Budget`. Constant evaluation asks for deterministic natives;
  the leaves program keeps the std's natives as today.
- **Results back:** a `Value` → `ConstantForm` conversion, the inverse of lowering's
  `constantValue`, one home, refusing what a constant can't hold.

## Decisions (human, 2026-12-21)
- D1 build-time evaluation · D2 purity enforced at evaluation · D3 annotations call-free ·
  D4 LSP doesn't evaluate, a manifest call is an error · D5 `K: keyof(R)` (within) ·
  D6 prelude `Pick`/`Omit` · D7 annotations not carried through Pick/Omit · D9 one default fuel
  per constant, a build option raises it · D10 refuse only clock, randomness and logging (and host
  externs); determinism within one environment · D11 P2 starts after veto's field-annotations task
  merges (it touches the leaves program) · D12 P2+P3 are in scope.
