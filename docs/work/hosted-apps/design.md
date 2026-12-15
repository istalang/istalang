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

The proposal is `docs/proposals/26-hosted-apps.md`; this file fixes the contracts and their owners. Evidence per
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

A Definition start entry (`definition/tables`) is:

```ts
interface Start {
  key: string;            // §17.3 spelling; a constant's field path appended for keyed constant functions
  kind: 'run' | 'context'; // 'run': a live or plain start makes a run; 'context': an ista start, called into a context
  function: FunctionId;   // the wrapper: decodes Json arguments, calls the target
  encode: FunctionId;     // the result encoder
  target: FunctionId;     // the entry a closure of the start runs (its `body` for ==); what runtime.keyOf reads
}
```

- The start rule (`foundation/language/starts.ts`) decides both kinds: `run` as today; `context` = top-level, has a
  body, not generic, by-value parameters, `ista` (sync or async), arguments `Decodable`, result `Encodable`.
- **Keyed constant functions:** every function value at a field path of a top-level constant's computed value that
  the start rule admits is a start with key `<constant key>.<field path>(<parameter types>)`, e.g.
  `/pkg/app.app.forms.approve.run(Unit, /lib/bpms/people.Viewer, …)`. A *named* function at a path keeps its own
  start key and adds none. One key spelling: the existing extern/start key writer extended with the path.
- `ista build --start <name>` accepts both kinds; a build keeps every start named and every keyed constant function
  of the constants it exports (§5).
- `main` is optional in a Definition already; `compile` requires it only without `--start`.

Owner: P2 adds `target` and keyed constant functions; P3 adds `kind: 'context'`.

## 2. Compile-time function values (P2)

- `ConstantForm`'s function case admits a named function (top-level, non-generic) and lowers it to the closure a
  body gets for the same name. The constant walk computes function conversions lowering already writes (a plain
  capture-free function widened to an async function type).
- Annotations: a `constant` place. Tool annotations stand on `const`, `ista const` and extern constants; their
  values go to the Definition's existing `annotations` field on the extern and context-constant entries, and to a
  constant's export.
- 5026's message reads the §5.1 list from the one place the checker decides it.

## 3. `runtime.keyOf` and `typeof` (P2)

- `/std/runtime`: `fn keyOf<F>(f: F) -> String? where F` is any function type (the std's function-type bound).
  Native: `closure.body ?? closure.function` looked up in a map target → key the codegen'd starts table derives
  (memoized per program); `none` when the closure has captures or the entry is no start's target.
- `typeof(<value path>)` in a type: a name, module-qualified name, or field reads on one. Resolves to the binding's
  declared type, or the type inferred at its declaration; never a narrowed type. An overloaded or generic function
  name is an error at the operand. Contextual keyword: `typeof` before `(` in a type, as `any` (§2.2). Formatter,
  VS Code grammar and the LSP's hover/semantic tokens learn it.

## 4. The host: activation (P3)

`Runtime` (`runtime/host`) gains:

```ts
activate(context: string, options: ActivationOptions): Promise<Activation>

interface ActivationOptions {
  call?: { id: string; start: string; arguments: Json }; // host-made call into the context; id chosen by the host
  externs: ExternBinding;                                // this activation's binding (replaces the per-runtime one)
  now: Instant;                                          // timers due by now fire; none later is waited for
  budget?: Budget;                                       // P6
}
interface Activation extends Advanced {                  // Advanced: state, spawned, logs, next timer, as `wake`
  answers: readonly Answer[];                            // host-made calls that ended in this activation
  waitingAt: readonly Waypoint[];
}
type Answer = { call: string } & ({ kind: 'returned'; value: Json } | { kind: 'panicked'; panic: PanicReport });
```

- **Scope:** the activation loads the context and the instances it spawns (prefetched into an overlay over the
  synchronous store, written back at the end), opens a runtime over exactly those (`OpenRuntimes.open` takes what to
  resume), runs the program's `_serve` job loop in a live run it owns, and drives with the existing `runUntil`
  up to `now`. At the end it disposes that runtime; unfinished jobs re-run at the next activation.
- **Host calls:** defined as `rt.call(context) f(args)` with no live caller: `invokeIn` takes `{program, options}`
  instead of reading them from a live run. The invocation persists the call id and its start's encoder in the
  snapshot (snapshot format bump), so a later activation reports its end in `answers`.
- **Effect keys:** `HostCall` gains `effect: string`, spelling (context, the segment or the job that made the call,
  index of the call within it), equal when that segment or job re-runs (as random draws are in a segment, §19.2),
  and `program` (the program identity). A job's part is the stable key it already re-runs under.
- **Externs per activation:** the store-wide extern registry (`extern-signatures.ts`,
  `InstanceStore.readExterns/writeExterns`) is deleted; §17.2's "refuses a program whose extern … different type"
  becomes "a host binds each program's externs". §17.2's two statements on extern constants and snapshots become
  one.
- **One program identity** for a program deployed from a Definition and from a built module; a built module
  (`istalang/live`) can be deployed into `createRuntime` and activated, so snapshots move between the two.
- **Refusals instead of hangs:** a watched instance missing from the store that is no child of a resident is a
  refusal, not "spawned but not made yet". `inspect` shows no wait for a job loop whose runtime is gone.
- `Runtime.open` and `wake` keep their meaning; `wake` is `activate` without a call.

## 5. The interface export (P4)

`ista build <entry> [--start …] --interface <file> [--const <name>]…` writes one JSON document, a persisted format
(`defineFormat('istalang-interface', 1, …)`), from the same compilation as the module written beside it:

```json
{
  "program": "<program identity>",
  "packages": { "/lib/bpms": { "name": "…/bpms", "version": "0.1.0" } },
  "types": { "/pkg/balances.Balance": { "type": "object", "properties": { … }, "required": [ … ] } },
  "starts": [{ "key": "…", "kind": "run|context", "mark": "live|ista|null", "async": true,
               "parameters": [{ "name": "params", "type": <KeyType>, "schema": <JSON Schema> }],
               "result": { "type": <KeyType>, "schema": <JSON Schema> },
               "location": "/pkg/request:41:1", "reaches": ["<extern or constant key>", …] }],
  "externs": [{ "key": "…", "kind": "constant|fn|type", "mark": "live|null", "async": false, "module": "/pkg/balances",
                "type": <KeyType>, "schema": <JSON Schema>, "annotations": [ … ], "location": "…" }],
  "constants": { "/pkg/app.app": { "value": <§17.4 JSON, functions as start keys>, "annotations": [ … ],
                                   "locations": { "<JSON pointer>": "<module:line:col>" } } }
}
```

- `KeyType`: the structured key type the Definition already uses; never re-parsed text.
- JSON Schema: one walk over the derived JSON forms, the third reader beside encoder and decoder; std codecs from a
  small table (§17.4's list); a declared codec or a generic extern's type parameter is `{}`; recursion is `$ref`
  into `types`.
- Reach: `reachedFromStarts` promoted from `definition/reached.test-kit.ts` to `definition/reached.ts`, rooted at
  any entry; over-approximate.
- A constant's value: a synthesized entry writes it through the encoders, each function part as its start key
  (known at compile time), run in process at build. Its locations come from the same walk.

## 6. Run budgets (P6)

```ts
interface Budget { fuel?: number; snapshotBytes?: number }
```

- Fuel: one unit per loop back edge and per function entry of the Definition's code, counted per step (a segment;
  a live run's stretch between waits). Codegen emits the decrement-and-check at loop headers and entries; the
  counter lives in the run. Exhausted: the panic "A step ran longer than its budget allows." (§12 catalog).
- Snapshot cap: checked where the snapshot writer already walks the state; exceeding it panics the step.
- Set through `ActivationOptions.budget`, `HostBinding`, and `istalang/live`'s start options. Absent: unlimited.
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

`required` means "must be answered" on every field type; `required: false` gives `Field<T?>`; an unanswered
required field shows "Required" from its view whenever `read()` fails, `checks.answered()` is deleted, and a
refusal is never `{}`. `serve` passes the current value with each `show` (`json.Json`). The generator validates
its input against the form schema, writes imports by module path, and a cleared number/date field is unanswered.

## 9. `examples/bpms-app` (P4)

Uses the new surface: no `dev-main.ista`, `_startKey` replaced by `runtime.keyOf`, `random.uuid()` op keys replaced
by effect keys, wiring with named functions. A test type-checks it and drives the leave request through
activations against a stub host (the WALKTHROUGH's steps), so it stays green in `verify`.
