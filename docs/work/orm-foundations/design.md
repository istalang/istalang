---
description: final state of orm-foundations — key-set type parameters (Pick/Omit), calls of pure functions in top-level constants; read before implementing or examining any phase
status: active
last_updated: 2026-12-21
tags: [orm, interface, mapped-types, constants]
---

# orm-foundations: design

Two independent features a typed ORM for hosted-app needs. Evidence: `research/*.md`.
Decisions marked **(D#)** are the human's (2026-12-21), listed at the end; plan review r1 (zira) folded in. Field annotations in the program interface went to veto's annotations work.

## 1. Key-set type parameters: Pick, Omit, projection (§8.1, §5.2, §4.2, §10.5)

`K: keyof(R)` (bare `:` on a type is `within`, §8.5) already means "a member of keyof(R) or a union
of them". It becomes a **key set** everywhere a key union is accepted. No new syntax. **(D5)**

```ista
fn pick<R: { [_]: Encodable }, K: keyof(R)>(r: R, ...keys: Array<K>) -> Pick<R, K>:
    struct{for F in keyof(Pick<R, K>): [F]: r[F]}

const row = pick(user, "id", "name")       # K = "id" | "name"; row: { id: Int, name: String }
type NoId<R: { [_]: Encodable }> = Omit<R, "id">   # "id" need not be named by R's shape
```

- `{ [F in K]: R[F] }` with `K: keyof(R)` is a mapped type, opaque until K is known; `R[K]` is the
  union of K's fields' types (opaque).
- **One representation of "keys of R but some":** the general `difference` type. `keyof(R) - K`
  and `keyof(R) - "x"` are a `difference` whose `of` is a key set; `isKey`, `mappedFields` and the
  key helpers (`struct-keys.ts`) accept it, and `KeysType` loses `without` (its readers and
  `withoutKeys` move to the difference). Written and printed forms are then one.
- **Inference:** a within-condition parameter given several arguments settles to their union
  through the existing settling of several bounds (`inference/settling/`), no key-set branch in the
  call path: `pick(user, "id", "name")` gives `K = "id" | "name"`.
- Prelude declares `type Pick<S, K: keyof(S)> = { [F in K]: S[F] }` and
  `type Omit<S, K: keyof(S)> = { [F in keyof(S) - K]: S[F] }`, TypeScript's names. **(D6)**
- Projection stays a struct comprehension; no new conversion. Field annotations and `JsonName` are
  not carried into a mapped type (still §21). **(D7)**
- `select`/`drop` are keywords; the ORM names its functions otherwise.

## 2. Calls of pure functions in top-level constants (§5.1, §5.5, §13.2, §17.3)

A top-level constant may call an unmarked function, generic ones included:
`const users = tableOf<User>("users", indexes: [["email"]])`, `const rules = rules<Leave>()`.

- **Evaluated while checking** **(D1, D13)**: the checker computes a constant lazily, once, through
  its existing per-constant memo (cycles stay 5027). Reaching a call, `Computation` asks the
  injected `ConstantEvaluator` for the closed instance's result: the evaluator lowers that
  instance and what it reaches into a side program (§3), runs it, and converts the result back
  into a `ConstantForm`. A constant is therefore a real form everywhere the checker reads one:
  bodies reading it (`flow-builder` `constant(site, type, form)`), other constants embedding it,
  map-key dedup (`formSemantics`), `dataOf`, hover, `--const`. No pending form exists.
- **The evaluator is a seam owned by the checker** (`ConstantEvaluator`: closed instance and
  arguments' forms → form or failure), implemented in lowering + the side-program runner, wired at
  composition roots: cli (`build`, `run`, `check`), `ista lsp` (so the editor shows a constant's
  panics and refusals), test kits, hosted-app's build. `package.ista` reading has none: a call in a
  manifest is an error. A compilation without an evaluator reports a call in a constant as needing
  one, never a partial value. **(D4, revised)**
- **Called code must be checked first:** evaluation needs the callee's instance lowered, so the
  checker finishes checking the callee's module before evaluating; a callee whose checking reached
  back into this constant is 5027.
- **Failures are diagnostics at the call:** a panic (`todo()` included) with its message and
  trace; a refused capability ("a constant's call can't read the clock"); running out of fuel. A
  constant reading a failed one reports nothing more.
- **Purity by binding, not by marking** **(D2, D10)**: the side program runs with the
  capabilities natives already declare (`runtime/natives`, run-/instance-capabilities) bound to
  refusing ones: the clock (`now`), the random source, the log. A future native reading them is
  covered without a table edit. Host externs have no host at build time and refuse. Determinism
  holds across consecutive builds in one environment: zone data and `runtime.version` are allowed.
- **Non-termination is §14 fuel** **(D9)**: the side program runs under a `Budget` (host/binding.ts),
  the counter hosts already set per step at run time. One default per evaluation, a build option
  raises it.
- **What a result may hold** (Value → form, one home, the inverse of lowering's `constantValue`)
  **(D14)**: what a constant may hold today; functions named as values (top-level functions, statics,
  generic instances), mapped back by their start keys; `any` and union members mapped back through
  their run type keys (`KeyType` → checker `Type`). Refused at the conversion, as a diagnostic at
  the call: a lambda the call created (its code lives in the side program, and the checker can't
  see captures statically), a handle (shared struct), a future, live or ista data. The checker
  refuses statically only what the call's result type already rules out (a future, a kinded type,
  a shared struct type).
- **Annotations stay call-free** **(D3)**; they may read a constant whose value came from a call.
- Struct comprehensions in compile-time constants stay §21. **(D15)**

## 3. Side programs: running compiled code at build time

One generic unit runs compiled code at build time; the interface's leaves program
(`--interface`/`--const` export) is its first user, moved onto it, constant evaluation its second,
later compile-time features (macros) its next. No second way to run code at build time.

- **Ownership:**
  - `compiler/lowering/side-programs/`: the request (closed function instances, each with its
    arguments as forms) and its lowering into one side Definition beside the program, never into
    it. Listed in `dependency-layers.mjs`.
  - `SideProgramRunner` (interface, same folder): runs a side Definition's entries, returning per
    entry `{ value: Value } | { failure: Panic | Refusal | OutOfFuel }` with message and trace.
  - Its one implementation: `runtime/side-program.ts`, beside `program.ts`, over `startLive` and
    the in-process backend, with the refusing binding (§2) and a `Budget`.
- **One policy for every side program:** the leaves program only runs codecs over compile-time
  values and calls no extern, so it runs under the same refusing binding. No per-request policy.
- **Enforced by lint:** only `runtime/side-program.ts`, the runtime and the test runner
  (`runtime/testing/run-tests.ts`) import `run/compiled/in-process.ts` (dependency-cruiser rule).
- `docs/arch/architecture.md` states build-time execution (side programs, the runner seam, its
  composition roots) and "constants have no run-time initialization; calls run while checking".

## Decisions (human, 2026-12-21)
- D1 build-time evaluation · D2 purity enforced at evaluation · D3 annotations call-free ·
  D5 `K: keyof(R)` (within) · D6 prelude `Pick`/`Omit` · D7 annotations not carried through
  Pick/Omit · D9 one default fuel per evaluation, a build option raises it · D10 refuse only clock,
  randomness and logging (and host externs); determinism within one environment · D11 the leaves
  move waits for veto's field-annotations task · D12 P2+P3 in scope.
- After plan review r1: D13 evaluate while checking, no pending form · D4 revised: `ista lsp`
  injects the evaluator, a manifest call is an error · D14 results: named functions and `any`
  members allowed, lambdas created by the call refused at conversion · D15 struct comprehensions
  in constants stay §21.
