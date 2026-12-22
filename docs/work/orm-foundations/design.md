---
description: final state of orm-foundations — key-set type parameters (Pick/Omit), calls of pure functions in top-level constants; read before implementing or examining any phase
status: active
last_updated: 2026-12-21
tags: [orm, interface, mapped-types, constants]
---

# orm-foundations: design

Two independent features a typed ORM for hosted-app needs. Evidence: `research/*.md`.
Decisions marked **(D#)** are the human's (2026-12-21), listed at the end; plan reviews r1 (zira)
and r2 (dimu) folded in. Field annotations in the program interface went to veto's annotations work.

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
- **Inference (D16):** a type parameter within a union of literals takes the literals it is given,
  joined into their union (TypeScript's): `pick(user, "id", "name")` gives `K = "id" | "name"`,
  and `tag("draft")` for `T: Status` gives `T = "draft"`. A key set is any such parameter whose
  literals are keys, however its bound is spelled (`keyof(Row)`, an alias, literals written out).
  Rejected: telling key sets apart by their bound's spelling (`keyof` kept on the reduced union):
  a concrete `keyof(Row)` reduces to plain literals, so it lost the feature exactly where the ORM
  uses it, and `K: "id" | "name"` written by hand never had it.
- Prelude declares `type Pick<S: {}, K: keyof(S)> = { [F in K]: S[F] }` and
  `type Omit<S: {}, K: String> = { [F in keyof(S) - K]: S[F] }`, TypeScript's names and rules.
  **(D6)** `Omit` takes any names, as TypeScript's does: `K: keyof(S)` was rejected, since a
  generic `Omit<R, "id">` over a shape not naming `id` would then be an error, "id" not being known
  among an opaque `R`'s keys.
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
- **The evaluator is a seam owned by the checker**, typed in §4 (`ConstantEvaluator`: closed
  instance and arguments' forms → `{ form } | { failure: ConstantFailure }`), implemented in lowering
  (`synthesized/side-programs/constant-evaluator.ts`) over the side-program runner. A `Program` names
  its runner (`Program.sideRunner`, an app seam like its loaders), and `compile.ts` `checkerOf` gives
  each program's checker the evaluator of its runner: the one place a program's checker is made
  (`checker/wiring/program/program-checking.ts`, which dependency-cruiser keeps to compile.ts and tests), so every
  app checks a program alike, whoever asks first. Composition roots give the runner: cli
  (`build`, `run`, `check`, `test`, `lsp`, through `cli/compile-entry.ts` `loadedSideRunner`, each
  taking `--constant-fuel`, loaded only when a command
  compiles), `ista lsp` (so the editor shows a constant's panics and refusals), test kits; hosted-app
  builds through `ista build`. `package.ista` reading has none: a call in a manifest is an error. A
  program without a runner reports a call in a constant as needing one, never a partial value.
  **(D4, revised)**
- **Called code is checked as lowering reaches it:** evaluation lowers the callee's closed instance
  while checking is still in progress, and lowering asks the checker for each body, which checks it
  then, at the grain of functions and the constants they read, never whole modules:
  `const rules = rules<Leave>()` with `rules` declared beside it in one module is no cycle. A reach
  that reads this constant back asks for a value still computing, the checker's own cycle, 5027.
- **Memoized by request:** an evaluation's result is derived from its side request (closed
  instance plus argument forms), so the evaluator memoizes each run's end by the lowered side
  Definition's bytes' hash (the run tables' hash, a program's identity, leaves code out, so it can't
  tell two calls apart), each module's line starts cut after the last offset its code cites, past
  which no trace reads them; an `ista lsp` re-check reuses every result whose request did not
  change, an edit after the code it runs included, never re-compiling it. The runs are a table of
  the checker's entries (`ConstantEvaluatorOf` is given them), not a memo of the evaluator's own: a
  snapshot takes over the runs its constants ask for from the one before it, and the rest go with
  that snapshot, so an editor holds two snapshots' runs however many edits it made.
- **A reach holding a mistake runs nothing:** only lowering knows every function a call lowers
  (those its arguments' values hold too: a named function, a field's, an `any` value's witnesses),
  and each body it lowers is checked within the constant's computation; so as it reads each body,
  before writing any of it, it asks the checker whether all it checked holds no error, a function's
  whole item included, nor the body's module's text or names (`CheckedClean`, the seam's third
  argument, `LoweringOptions.checkedClean`, answered by `checked-clean.ts` alone), and stops at one
  that doesn't (`LoweredMistake`); a constant read with no value stops it too, as does the error
  type a declaration with a mistake leaves where lowering lays a type out (a type declared in a
  module not checked yet). The call runs nothing then, and the mistake is reported where it is;
  lowering itself still assumes code checked clean, as a build's does. An annotation on code the
  call lowers that reads the constant back is an annotation cycle (5961). Rejected: the checker
  walking the call's reach first, by calls and named constants, a second answer to the same question
  which missed what arguments' values hold.
- **Failures are diagnostics at the call**, one per `ConstantFailure` variant (§4): a panic
  (`todo()` included) with its message and trace; a refused capability ("a constant's call can't
  read the clock"); running out of fuel; a result no form can hold. A constant reading a failed one
  reports nothing more.
- **Purity by binding, not by marking** **(D2, D10)**: the side program runs with the
  capabilities natives already declare (`runtime/natives`, run-/instance-capabilities) bound to
  refusing ones: the clock (`now`), the random source, the log. A future native reading them is
  covered without a table edit. A refusal ends the run as the `refused` outcome (§4), never as a
  panic nor a JavaScript throw escaping the run; the log refuses inside `startLive`, which owns the
  run's log records today. Host externs have no host at build time and refuse. Determinism
  holds across consecutive builds in one environment: zone data and `runtime.version` are allowed.
- **Non-termination is §14 fuel** **(D9)**: the side program runs under a `Budget` (host/binding.ts),
  the counter hosts already set per step at run time. One default per evaluation
  (`defaultSideFuel`, definition/runs/side-programs.ts), which every compiling command's
  `--constant-fuel` raises alike, so a program `build` accepts `run`, `check`, `test` and the
  editor accept with the same option.
- **A constant's call is read as a value**: its side call says so (`SideCall.reads`), so its start
  lists no encoder and no codec of its result runs; the leaves' calls read JSON.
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

- **Synchronous** (P3b): the checker asks while it checks, which is synchronous, and a side call
  is simple code (a marked callee is refused, 5606), so it returns at once. The host's start body
  (`host/entries/programs.ts` `starting`, a generator yielding its root call's outcome to settle) is
  driven by the host asynchronously and by a side run now (`startRunNow`, `runtime/program.ts`
  `startLiveNow`); `SideProgramRunner.run` returns its ends, no promise.
- **Ownership** (as built in P2, moved in P3b; the compiler can't import the runtime, so the seam
  sits in `definition/`, which both import):
  - `definition/runs/side-programs.ts`: `SideProgram` (a side Definition and its start keys, one per
    call) and `SideProgramRunner` (runs each start on its own, giving each its `LiveEnd`, §4,
    unchanged: no second failure shape). `definition/runs/live-ends.ts`: `LiveEnd`.
  - `compiler/lowering/synthesized/side-programs/`: the request (`side-calls.ts`: `SideRequest` of
    `SideCall`s, a closed call and its arguments as forms with their types, each lowered as a start
    of its own, `listSideCalls`), its lowering (`side-lowering.ts` `lowerSideProgram`, over
    `lower.ts`'s `tablesOf` and `lowerReached`, handing the lowering back), the constant evaluator
    and reading a value back (`constant-evaluator.ts`, `result-forms.ts`). The interface's described
    program sits beside the interface (`synthesized/boundary/program-interface/described-program.ts`).
  - A side call whose result no codec writes (a function, a struct holding one) is listed with no
    encoder: a Definition's start `encode` is optional for it alone (format v26, run tables v8), and
    its `LiveEnd` carries no JSON.
  - Its one implementation: `runtime/host/side-program.ts` (`sideProgramRunner(natives)`), over
    `startLiveNow` and the in-process backend, with the refusing binding (§2:
    `HostBinding.refusing`, checked where each capability is reached,
    `runtime/run/executions/refused-capabilities.ts`) and a fuel `Budget` (default 50,000,000,
    `--constant-fuel`). No second start path: the host's start itself ends as a `LiveEnd`.
- **One policy for every side program:** the leaves program only runs codecs over compile-time
  values and calls no extern, so it runs under the same refusing binding. No per-request policy.
- **Enforced by lint:** only the runtime (its host, the side-program runner, the test runner)
  imports `run/compiled/in-process.ts` outside tests (dependency-cruiser
  `in-process-compiled-outside-runtime`).
- `docs/arch/architecture.md` states build-time execution (side programs, the runner seam, its
  composition roots) and "constants have no run-time initialization; calls run while checking".

## 4. Seam types

Both seams are typed here so P2 and P3a, built in parallel, meet without a converter.

```ts
// foundation/language/run-failure.ts: how a run fails, the one shape every layer reads
// (beneath every layer, so the checker's seam and the runtime share it without importing each other).
type RunFailure =
  | { kind: 'panicked'; message: string; trace: string }
  | { kind: 'refused'; capability: 'clock' | 'random' | 'log' | 'host'; trace: string }
  | { kind: 'outOfFuel'; trace: string };

// definition/runs/live-ends.ts (P2; the runtime's start produces it, the compiler's seam names it).
// `finished` keeps `outcome`/`text` for the JSON readers (live/program.ts, goldens) and adds the
// run's `value`; fuel and refusal are no longer panic messages.
type LiveEnd =
  | { kind: 'finished'; value: Value; encoded: { outcome: unknown; text: string } | undefined }
  | { kind: 'failed'; failure: RunFailure }
  | { kind: 'unsettled' };

// compiler/checker (P3a): the evaluator seam.
type ConstantFailure = RunFailure | { kind: 'unconvertible'; what: string /* "a lambda the call made" */ };
interface ConstantEvaluator {
  evaluate(instance: ClosedInstance, args: readonly ConstantForm[]):
    { form: ConstantForm } | { failure: ConstantFailure };
}
```

- `RunFailure` sits in `foundation/language/` as a language outcome (panics §12, fuel and
  refusals §14), the only layer both the checker and the runtime see; its banner and
  `architecture.md` say so, so the folder stays the language's vocabulary.
- The memo key is the lowered side Definition's hash, so a re-check still lowers before looking
  up: lowering is cheap next to compiling and running, and a checker instance identity is not
  stable across LSP edits. Keyed by closed instance plus argument forms only if lowering is
  measured costly.
- `unconvertible` is the evaluator's own (Value → form, §2), not a run's: a run never produces it.
- Readers of `LiveEnd` (`live/program.ts`, `cli/program-interface.ts`, goldens, the runner) all
  move to this shape in P2; no reader matches message text. What each variant says is
  `failureMessage` (`foundation/language/failure-messages.ts`, beside `run-failure.ts`, which stays
  P3a's contract file); a host shown only text imports it as `istalang/failure-messages`.
- `ClosedInstance` is the checker's `FunctionInstance`, its arguments one form per parameter.
- A named function's form (`ConstantCode` `named`) holds its `instance` and `binding`, all its
  readers use, so a function value a run gave maps back to one: its closure's entry, found by its
  key's number in the side Definition (`DefinitionTables.loweredByNumber`), is that instance's own.

## Decisions (human, 2026-12-21)
- P3b, on default while open with the human: a build-time `Error` default `trace` and a template's
  `toString` in a constant are allowed; the trace is where the build ran the call.
- P3b, tech-lead: side runs are synchronous (one start body, two drivers); a start lists no encoder
  only for a side call no codec writes (`LiveEnd.finished.encoded` optional).
- D1 build-time evaluation · D2 purity enforced at evaluation · D3 annotations call-free ·
  D5 `K: keyof(R)` (within) · D6 prelude `Pick`/`Omit` · D7 annotations not carried through
  Pick/Omit · D9 one default fuel per evaluation, a build option raises it · D10 refuse only clock,
  randomness and logging (and host externs); determinism within one environment · D11 the leaves
  move waits for veto's field-annotations task · D12 P2+P3 in scope.
- After plan review r1: D13 evaluate while checking, no pending form · D4 revised: `ista lsp`
  injects the evaluator, a manifest call is an error · D14 results: named functions and `any`
  members allowed, lambdas created by the call refused at conversion · D15 struct comprehensions
  in constants stay §21.
- D16 (human, after P1 review): literal-union bounds take the given literals (option A); §8.1
  rule 3 changes, strings and ints alike.
