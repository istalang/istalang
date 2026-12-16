---
description: final state of the hosted-apps task (proposal 26) — the contracts each phase builds toward: start table entries, the activation API, effect keys, per-activation externs, function keys and runtime.keyOf, typeof in types, the interface export format, run budgets, the checker fixes; read before forking or examining any hosted-apps phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [design, host, runtime, starts, keys, interface, budgets, checker]
---

# Hosted apps — design

The proposal is `docs/proposals/done/26-hosted-apps.md`; this file fixes the contracts and their owners. Evidence per
item: `research/` (r1 host boundary, r2 function values, r3 interface/keys/bundles, r4 checker, r5 FormBuilder,
r6 cross-check). Proposal 10 is not implemented here; nothing below may contradict it (proposal 26 § Interplay).

## Principles every phase keeps

- Extends only: every program valid at the task's base stays valid. `typeof` is a contextual keyword.
- One home per rule: the start rule (`foundation/language/starts.ts`), JSON forms (the derived-form table the
  encoder and decoder read), fact forking/joining (the checker's branches), the job loop (`/std/runtime`'s `.ista`).
- Everything the runtime executes is in the Definition and runs alike on every backend (one today: codegen).
- Spec first in each phase: the phase edits its spec sections in the same commit as the behaviour. Spec headings
  are test keys (spec-example tests); renaming one means updating its tests.

## 1. Starts

A Definition start entry (`definition/tables/index.ts` `start`) becomes:

```ts
const start = z.strictObject({
  key: z.string(),               // §17.3 spelling, unchanged
  function: functionId,          // the wrapper: decodes Json arguments, calls the target
  encode: instanceReference,     // the result encoder, unchanged
  target: functionId,            // the entry a closure of the start runs (its `body` for ==); what keyOf reads
  runs: z.enum(['run', 'context']), // where a host call runs it (P3)
});
```

- A start's `runs` is stored: a plain `ista fn` compiles to the same `mode` as an unmarked `fn`, so the target's
  mode can't tell a context start from a run start.
- The start rule (`foundation/language/starts.ts`) admits, besides today's: top-level, has a body, not generic,
  by-value parameters, `ista` (sync or async), arguments `Decodable`, result `Encodable`.
- `ista build --start <name>` accepts both kinds. `main` is optional in a Definition already; `compile` requires it
  only without `--start`, and a manifest's `programs` entry names the entry module.

Owner: P2 (`target`, no-`main` builds); P3 (ista starts and calling them into contexts).

## 2. Compile-time function values (P2)

- `ConstantForm`'s function case admits a named function (top-level or static, with any type arguments it is given,
  as §5.1 says) and lowers it to the closure a
  body gets for the same name. The constant walk computes function conversions lowering already writes (a plain
  capture-free function widened to an async function type).
- Annotations: a `constant` place. Tool annotations stand on `const`, `ista const` and extern constants; their
  values go to the Definition's existing `annotations` field on the extern and context-constant entries, and to a
  constant's export.
- 5026's message reads the §5.1 list from beside the walk deciding it (`computedValues`); 5021's alike, beside
  `typeof`'s reading.

## 3. `runtime.keyOf` and `typeof` (P2)

- `/std/runtime`: `keyOf<F>(f: F) -> String?`, generic over the value: a bound over function types would carry the
  result type, which ista code can't hold when it is a live future (§9.1); anything not a keyed start gives `none`. Native: `closure.body ?? closure.function`
  looked up in the map target → key derived from the program's starts table (memoized per program); `none` when
  the closure has captures or its entry is no start's target. Keyed: top-level named functions and the lambda a
  top-level constant holds, both already starts. No new key spelling.
- `typeof(<value path>)` in a type: a top-level value (const, ista const, extern constant, non-generic
  non-overloaded top-level function), bare or module-qualified, or field reads on one; locals and parameters are
  refused. Resolves to the binding's
  declared type, or the type inferred at its declaration; never a narrowed type. An overloaded or generic function
  name is an error at the operand. Contextual keyword: `typeof` before `(` in a type, as `any` (§2.2). Formatter,
  VS Code grammar and the LSP's hover/semantic tokens learn it.

## 4. The host: activation (P3)

`DeployedProgram` (`runtime/host/programs.ts`) gains `activate`; `Runtime.wake` is deleted, its callers activate
without a call:

```ts
activate(instance: string, options: ActivationOptions): Promise<Activation>   // a context or a spawned instance

interface ActivationOptions {
  call?: { id: string; start: string; arguments: readonly unknown[]; create?: boolean }; // positional JSON, as a start's
  externs?: HostExterns; // HostEntry: this entry's binding (default none); HostBinding.externs and RuntimeBinding are removed
  now?: bigint;            // overrides the binding's clock for this activation; timers due by it fire
  signal?: AbortSignal;    // the host's abort: stop at the next commit; otherwise host answers are awaited until none is pending
  budget?: Budget;         // HostEntry, §6: laid over the runtime's field by field
}
interface Activation extends Advanced {        // Advanced: state, spawned, logs, next timer
  answers: readonly Answer[];                  // host-made calls that ended in this activation
  waitingAt: readonly Waypoint[];              // includes jobs still owed
  ended: readonly string[];                    // instances that ended here; the host wakes their watchers
}
type Answer = { call: string } & (
  | { kind: 'returned'; value: unknown }
  | { kind: 'panicked'; message: string; trace: string }
  | { kind: 'unanswered' });                   // the instance ended with the call still running
```

- **Structural first (own commits, before activation):** `invokeIn` takes `{program, options}` instead of reading
  them from a live caller; `OpenRuntimes.open` takes what to resume; the store-wide extern registry
  (`extern-signatures.ts`, `InstanceStore.readExterns/writeExterns`) is deleted and every host entry that runs code
  (`start`, `activate`, `retry`, `terminate`) runs in a world of its own over the shared store with its
  `HostExterns`; `createRuntime` keeps only the deployed programs; `durable-world.ts` (449 lines) is split by concern.
- **Scope:** the activation prefetches the context, the instances it spawned and those it watches into an overlay
  over the synchronous store; opens a runtime over the context and its spawn; runs the program's `_serve` job loop
  in a live run it owns; drives with the existing `runUntil` up to `now`, waiting for host futures jobs await until
  nothing is ready or pending, or `signal` aborts (then it stops at the next commit). It writes the overlay back in
  one store batch at the end and disposes the runtime; unfinished jobs re-run next activation.
- **Calls:** `call` without `create` into a missing context is refused; a context made by another program is
  refused. The invocation persists the call id and its start's encoder in the snapshot (snapshot format bump).
  A call is answered once: a context's panic answers every host call running in it, so a retry or termination
  answers none again (no `unanswered` there). Read back, a call is answered as the world answered it at the last
  commit (`Resident.callsAtCommit`, which a crash-at-every-await rerun needs for in-world callers), else a host's
  from its snapshot, else no one (`readBackCalls`).
- **Effect keys:** `HostCall` gains `effect: string | undefined`, spelled `<instance>#<n>` for calls a context's segment
  makes, `n` the instance's sequence number (one counter over its life for random draws and effect keys, snapshot
  field included), served by an `effects` capability beside `random`. Calls from live runs, jobs included, have none. `HostCall` also gains `program` (the program identity).
- **§17.2:** "refuses a program whose extern … different type" becomes "a host binds each program's externs"; its
  two statements on extern constants and snapshots become one.
- **One program identity** for a program deployed from a Definition and from a built module; a built module
  (`istalang/live`) deploys into `createRuntime` and activates, so snapshots move between the two.
- **Refusals instead of hangs:** a watched instance absent from the store that is no child of a resident is a
  refusal. `inspect` shows no wait for a job loop whose runtime is gone.
- `Runtime.open` keeps its meaning for live code.

## 5. The interface export (P4)

`ista build <entry> [--start …] --interface <file> [--const <name>]…` writes one JSON document from the same
compilation as the module written beside it. Homes: the interface is built in lowering's boundary folder
(`compiler/lowering/synthesized/boundary/program-interface/`: description, describe, assemble, the JSON Schema
writer `json-schemas.ts`, `constant-export.ts`, `constant-leaves.ts`), beside the encoder and decoder; its persisted
format is `definition/formats/interface.ts` (`istalang-interface` v1); the interface is an optional product of the
one compilation (`compileProgram(…, describe?)`), and the CLI's build command runs the leaves program. No new layer.
Named types are `{"$ref": "#/$defs/<key>"}`, with `types.read` or `types.write` given as `$defs`: a schema
describes its JSON the way it crosses, what the program reads (a start's parameters, an extern's result) as its codecs
read it, what it writes (a start's result, an extern's parameters, a constant) as they write it (`JsonDirection`).

```json
{
  "program": "<program identity>",
  "packages": { "/lib/bpms": { "name": "…/bpms", "version": "0.1.0" } },
  "types": { "read": { "/pkg/balances.Balance": { "type": "object", "properties": { … }, "required": [ … ] } },
             "write": { … } },
  "starts": [{ "key": "…", "mark": "live|ista|null", "async": true,
               "parameters": [{ "name": "params", "type": <KeyType>, "schema": <JSON Schema> }],
               "result": { "type": <KeyType>, "schema": <JSON Schema> },
               "location": "/pkg/request:41:1", "reaches": ["<host extern key>", …] }],
  "externs": [{ "key": "…", "kind": "constant|fn", "mark": "live|null", "async": false, "module": "/pkg/balances",
                "type": <KeyType>, "schema": <JSON Schema>, "annotations": [{ "type": <KeyType>, "value": … }],
                "location": "…" }],
  "constants": { "/pkg/app.app": { "value": <§17.4 JSON, functions as start keys>, "annotations": [ … ],
                                   "locations": { "<JSON pointer>": "<module:line:col>" } } }
}
```

- A start's `mark` decides where a host's call runs it (`ista` in a context, else a run); the Definition stores
  `runs` for the runtime, the interface doesn't repeat it.
- The two directions differ: a writer writes every key and a `Float`'s NaN as `null`; a reader does without a key it
  can default and reads an `@JsonBigInt` from an integer too.
- An extern struct (`kind: type`) isn't exported: it has no key to bind; its values cross as its host's JSON.
- `KeyType`: the structured key type the Definition already uses; never re-parsed text.
- JSON Schema: one walk over the derived JSON forms (`compiler/checker/rules/boundary/json-forms.ts`), the third
  reader beside encoder and decoder; std codecs from a small table (§17.4's list); a declared codec or a generic
  extern's type parameter is `{}`; recursion is `$ref` into `types`.
- Reach: `reachedFromStarts` promoted from `definition/reached.test-kit.ts` to `definition/reached.ts`, rooted at
  any entry; over-approximate.
- A constant's value: a compile-time walk of the constant's `ConstantForm`, descending only along parts that lead
  to a function. Every function-free part is a leaf written by its own type's real codec, all leaves in one run of a
  small build-only program run by the CLI's build command (lowering may not import the runtime); a function part is
  written as its start key, from the same `Startable` the module lists, and a function with none fails the build at
  its location. The walk shapes containers on the way to a function as the encoder does, naming keys through the
  derived form's `JsonField.key`; a property test holds the two equal (on function-free values, the walk forced to
  descend gives exactly the encoder's JSON). `locations` come from the same walk.
- The schema property test validates with a maintained JSON Schema validator (a dev dependency); that is a
  different job from P5's input validation, which type-checks against `form-spec.ts`.

## 6. Run budgets (P6)

```ts
interface Budget { fuel?: number; snapshotBytes?: number }   // owned by P6; P3 passes it through activate
```

- Fuel: one unit per loop back edge and per function entry of the Definition's code, counted per step (a segment;
  a live run's stretch between waits). Codegen emits the decrement-and-check at loop headers and entries; the
  counter lives in the run. A native call costs units in proportion to the elements it walks or makes (one for a
  constant-time native), declared beside each native in its natives table. Exhausted: the panic "A step ran longer than its budget allows." (§12 catalog).
- Snapshot cap: checked where the snapshot writer already walks the state; exceeding it panics the step.
- Set through the runtime's binding and each host entry (`HostEntry {externs?, budget?}`, which a start's, an
  activation's, a retry's and a termination's options extend), laid over the runtime's field by field; `istalang/live`'s
  start takes fuel only. Every field is checked as a non-negative safe integer where it is given. Absent: unlimited.
- A native's cost is declared, or spent by what does the work (`spentBy`: the native, or its context's changes and
  `==`); `walks`/`makes` count only a string's, an array's or a map's elements. `log.write` is charged by size.
- The check's cost is measured with the existing benchmarks; unbudgeted runs pay nothing measurable.

## 7. Checker (P1)

- `select`: case futures are checked first, each body runs from those facts, ends join; the fork/join lives in the
  checker's branches unit shared by `if`, `match` and `select`.
- Inference binds a type variable to a type as written, never its unfolding (recursive aliases such as `Json`);
  static-witness lookup answers alike for both.
- Generic calls take the expected result type into inference (§8.1 rules 1–2), for witnesses and function values.
- A computed (mapped) struct type has a deferred JSON form, met when each entry's type meets the codec trait,
  chosen at instantiation through the existing deferred-requirement path.
- Diagnostics: none-member union mismatch names the union (`keyof(Balance)` = `"days" | "person"`) and the
  literal; bare variant shadowed by a prelude type says to qualify; 5725 suggests `sendable`/`inert`; 5230 names
  the other holder and is reported once.

## 8. FormBuilder (P5)

- `required` means "must be answered" on every field type; `required: false` gives `Field<T?>`. An unanswered
  required field shows "Required" from its view whenever `read()` fails; `checks.answered()` is deleted; a
  refusal is never `{}`.
- `serve`'s `show` receives the current value as `json.Json`.
- The generator (`generator/generate.ts`, 1133 lines) is split by concern first, in its own commit. Then its input
  is validated against `form-spec.ts`'s own types: the JSON text, embedded verbatim, is type-checked as
  `const satisfies FormDocument` with `tsc` (TypeScript 7 has no JS compiler API), errors reported at the JSON's line and column
  (one home for the rules; zod can't express the spec's type-level relations); it writes imports by module path; a cleared number/date field is
  unanswered.

## 9. `examples/bpms-app` (P7)

Uses the new surface: no `dev-main.ista`; `_startKey` replaced by `runtime.keyOf`; wiring names top-level functions
(each a listed start, so `--const app` exports it); a segment's extern writes keyed by effect keys, while writes a
job makes keep an op key drawn in the segment (jobs carry no effect key until proposal 9's `jobKey()`); P5's
FormBuilder API; `Outcome.Cancelled` qualified. A test type-checks it, exports its interface, and drives the leave
request through activations against a stub host (the WALKTHROUGH's steps), in `verify`. The repeated `Inbox` send
after a restore (debts.md) is fixed first, in the runtime.

## Contract changes mid-flight

A phase that finds a contract here wrong asks the tech-lead; the tech-lead updates this file first, then tells
every affected running phase.
