---
description: what the toolchain's runtime already gives an execution host (deploy, start, activate, stores, externs, messaging, spawning, time, browser, interface) and what a host must still write, for redesigning examples/hosted-app as one small TS host running workflows on Node and views in a browser linked by messages
status: active
last_updated: 2026-12-19
tags: [hosted-app, research, runtime, host, boundary, browser, messaging]
---

# Runtime capabilities for a two-sided execution host

Evidence is file paths (worktree root), quoted signatures and spec § quotes. "Not found" means searched and absent.

## 1. Public host API

### Package exports (`package.json`)

| Subpath | File | What |
| --- | --- | --- |
| `istalang/runtime` | `src/runtime/host/index.ts` | `createRuntime`, `Runtime` (only these two are exported) |
| `istalang/live` | `src/live/program.ts` | `program(embedded, code)`, `LiveProgram`, `LiveStart`, `LiveEnded` (a built module default-exports `program(…)`) |
| `istalang/store` | `src/runtime/store.ts` | `InstanceStore`, `memoryStore()` |
| `istalang/clock` | `src/runtime/clock.ts` | `Clock`, `realTime`, `ManualClock` |
| `istalang/stdlib` | `src/stdlib/natives.ts` | `stdNatives` |
| `istalang/json` | `src/definition/formats/codec.ts` | `encodeJson`, `decodeJson` (canonical JSON, bigint ints) |
| `istalang/refusal` | `src/runtime/refusal.ts` | `Refusal` (`reason`: `missingNatives`, `noJsonForm`, `unfitJson`, `notPanicked`, `reservedName`, `notStartable`, `unknownInstance`, `otherProgram`, `unknownDefinition`, `snapshotMismatch`, `unfitSeed`, `unfitBudget`) |
| `istalang/formatter` | formatter | n/a |

Not exported by any subpath: `HostExterns`, `HostCall`, `HostResolver` (`runtime/host/boundary/host-natives.ts`), `DeployedProgram`, `Activation`, `ActivationOptions` (`entries/`), `InstanceState`, `Advanced`, `Answer`, `Inspection`, `LogRecord` (`runtime/instance-state.ts`), `HostBinding`, `Budget`, `HostReports` (`host/binding.ts`), `interfaceFormat`/`ProgramInterface`, `snapshotFormat`, `directoryStore` (`src/cli/directory-store.ts`). The example works around it: `export type HostExterns = NonNullable<LiveStart['externs']>` (bridge/program/world.ts) and a hand-typed `InterfaceFile`.

### `createRuntime` (`src/runtime/host/index.ts`)

```ts
export interface Runtime extends InstanceCalls {
  readonly deploy: (program: EncodedDefinition | WorldProgram) => DeployedProgram;
}
export function createRuntime(binding: HostBinding): Runtime;

// host/binding.ts
export interface HostBinding {
  readonly natives: Natives;          // stdNatives
  readonly clock: Clock;
  readonly seed: Uint8Array;          // 32 bytes
  readonly store: InstanceStore;
  readonly reports?: HostReports;     // logs + panics no call hears
  readonly budget?: Budget;           // { fuel?, snapshotBytes? }
  readonly holderTestMode?: HolderTestMode;
}
export interface HostReports {
  readonly logs: (records: readonly LogRecord[]) => void;
  readonly panicked: (instance: string, panic: { message: string; trace: string }) => void;
}
export interface HostEntry { readonly externs?: HostExterns; readonly budget?: Budget }

// entries/instance-calls.ts
export interface InstanceCalls {
  readonly retry: (instance: string, entry?: HostEntry) => Promise<Advanced>;
  readonly terminate: (instance: string, entry?: HostEntry) => Promise<Advanced>;
  readonly inspect: (instance: string) => Inspection;          // last commit, runs nothing
  readonly programOf: (instance: string) => DeployedProgram;
}
```

Deploy: a built module's `live.compiled` (a `WorldProgram`: tables + hash + code) is taken as is, nothing written to the store; an `EncodedDefinition` is validated, compiled in process and written to the store once under its hash. Program identity = run tables' hash (`keyedTablesOf`), same for a built module and its Definition. A snapshot read back needs its program: deployed in this runtime (`byHash`) or its Definition in the store, else `Refusal('unknownDefinition')`.

### `DeployedProgram` (`src/runtime/host/entries/programs.ts`)

```ts
interface StartRequest extends StartOptions, HostEntry {
  readonly function?: string;              // start key; main by default
  readonly arguments?: readonly unknown[]; // JSON, ints as bigint
}
export interface DeployedProgram {
  readonly hash: string;
  readonly tables: RunTables;              // tables.starts[].key lists start keys
  readonly start: (name: string, request?: StartRequest) => Promise<Advanced>;
  readonly activate: (context: string, options?: ActivationOptions) => Promise<Activation>;
  readonly outcomeText: (finished: Finished) => string;
}
```

- `start` runs **live or simple code only** (`notStartable` for ista) as a live run named `name` (what `runtime.id()` reads), in memory, never stored; settles when the root's outcome settles (`finished`), or `waiting` when the world goes idle with it unsettled. The contexts it reaches (`runtime.run`, `Runtime.open`) are the world's, committed to the runtime's store.
- `activate` (`entries/activation.ts`):

```ts
interface HostContextCall extends StartOptions {
  readonly id: string;                     // host's id; the answer carries it
  readonly start: string;                  // key of an ista start
  readonly arguments?: readonly unknown[];
  readonly create?: boolean;               // make the context if the store lacks it
}
export interface ActivationOptions extends HostEntry {
  readonly call?: HostContextCall;
  readonly now?: bigint;                   // default clock.now()
  readonly signal?: AbortSignal;           // stops waiting for job answers
}
export interface Activation extends Advanced {
  readonly answers: readonly Answer[];
  readonly waitingAt: readonly WaitingPoint[];
  readonly ended: readonly string[];       // host wakes their watchers
}
```

It runs one instance (and what it spawns there) until all waits; fires timers due by `now` (no later one waited for); serves `delegate` jobs and waits for host answers to them until none pends or `signal` aborts (a job cut off re-runs next time); writes all commits as **one batch** at the end (`Batch` → `store.writeSnapshots`). Refuses `unknownInstance` (no call, or call without `create` on a missing context) and `otherProgram`. The host serializes activations per instance ("a lease"; "the runtime doesn't check it").

### State shapes (`src/runtime/instance-state.ts`)

```ts
export type InstanceState =
  | { kind: 'ready' }
  | { kind: 'waiting'; until: bigint | undefined; watching: readonly string[] }
  | { kind: 'finished'; outcome: Value; encoded?: unknown }
  | { kind: 'panicked'; message: string; trace: string }
  | { kind: 'terminated'; message: string; trace: string };
export interface Advanced { state: InstanceState; spawned: readonly string[]; logs: readonly LogRecord[] }
export type Answer = { call: string } & (
  | { kind: 'returned'; value: unknown } | { kind: 'panicked'; message: string; trace: string } | { kind: 'unanswered' });
export interface Inspection { state: InstanceState; waitingAt: readonly WaitingPoint[] }
export interface StartOptions { crashEveryAwait?: boolean }
```

### `istalang/live` (`src/live/program.ts`)

```ts
export interface LiveStart extends Pick<HostEntry, 'externs'> {
  function?: string; arguments?: readonly unknown[]; name?: string;
  clock?: Clock; seed?: Uint8Array; budget?: Pick<Budget, 'fuel'>;
}
export interface LiveProgram {
  readonly starts: readonly string[];
  readonly start: (start?: LiveStart) => Promise<LiveEnded>;
  readonly compiled: WorldProgram;          // deploy this into createRuntime
}
export type LiveEnd =
  | { kind: 'finished'; outcome: unknown; text: string }
  | { kind: 'panicked'; message: string; trace: string }
  | { kind: 'unsettled' };
```

`start` goes through `startLive` (`src/runtime/program.ts`), which makes a **fresh `memoryStore()` per start** that ends with it: nothing persists. Persisting requires `createRuntime(...).deploy(live.compiled)`.

### Store (`src/runtime/store.ts`) — all synchronous

```ts
export interface InstanceStore {
  readonly readDefinition: (hash: string) => Uint8Array | undefined;
  readonly writeDefinition: (hash: string, bytes: Uint8Array) => void;
  readonly readSnapshot: (instance: string) => string | undefined;
  readonly writeSnapshots: (snapshots: ReadonlyMap<string, string>) => void; // atomic batch where it can
  readonly instances: () => readonly string[];   // all names; Runtime.open resumes them all
}
```

What is persisted and when: one snapshot text per instance name (context key, or `<parent>/<n>` for spawned), replaced at every commit = every ista `await` (§14 "Every `await` in ista code commits"), each segment's commit written before its effects (answers, spawns, ends, logs) leave (`host/durable-world.ts`, `instances/commits.ts`). Activation: one batch at its end. `Runtime.open`/live start worlds: per segment. Definitions only when deployed as `EncodedDefinition`. Logs are never persisted ("a host that crashes before taking them loses them", §17.3).

## 2. Messaging

**Within one instance:** `Slot<T>` (prelude), `Inbox<T>` (`src/stdlib/inbox/inbox.ista`, `send`, `sendRevertible`, `receive() -> Future<T, Ista>`, `pending()`), `fanout.Bus<M>`, `rpc.Method<P,R>`. All are shared structs / handles: **not sendable** (§7.4: "Handles other than `sendable` ones, such as futures, slots, `Shared` values, inboxes and weak references ... never leave the instance that created them").

**Between instances, runtime-native:** not found as a send primitive. What exists:
- `spawn` copies sendable captures into the new instance (one-shot, at start).
- `Instance<T>` (`extern sendable struct Instance<T>`, prelude.ista:610) is sendable, has only `result()`; "it isn't `Encodable`, so it never crosses to the host" (§17.1).
- Live code: `rt.call(key) f(args)` / `runtime.run(key) f` (`src/stdlib/runtime/runtime.ista`) runs an ista lambda in context `key`; panics if `key` holds `/`, so it can't reach spawned instances. Ista code can't call it (it's `live`).
- Context constants (§7.1): "A top-level `ista const` holds one value per context ... a slot, an inbox"; per instance (`run/instances/context-constants.ts`), spawned instances included.

So the addressable thing is **a name string** (a context key, or `runtime.id()` of a spawned instance) plus a start key of a function that writes into that instance's `ista const` inbox.

**Host → waiting instance (activation mode):** a host call into it. Pattern proven by `src/runtime/host/entries/activation.test.ts`:

```ista
ista const answers = Inbox.create<String>()
ista async fn ask() -> String: await answers.receive()
ista fn deliver(answer: String): answers.send(answer)
```
```ts
await program.activate('case', { call: { id: 'd', start: '/pkg/main.deliver(String)', arguments: ['yes'], create: false } });
// answers: [{call:'d',kind:'returned',value:null}, {call:'a',kind:'returned',value:'yes'}]
```
It works for a spawned instance too: the test `activate('p/1', { call: …'stop()' })`. Spec §17.3 words it as "Activate a **context**", and `rt.call` refuses `/`; activation does not check. That is a double standard (see §8).

**Host → instance (Runtime.open / live mode):** "No host fills an instance's future: what reaches an instance from outside is a call into it as a context, a delegated job's result among them" (docs/arch/boundary.md). The host resolves a **live** future its `extern live async fn` gave (`call.resolver()` or a returned Promise); live code then `rt.call(key) { box.send(m) }`. Ista code can also await a host-provided value through a job: `await runtime.delegate queue.receive()`.

**Instance → host:** an unmarked `extern fn emit(msg: T)` called directly from ista code; synchronous; the host extern gets `(…args, call: HostCall)`:

```ts
export interface HostCall {
  readonly instance: string;          // caller's name: route replies by it
  readonly program: string;           // runtime.version()
  readonly effect: string | undefined;// idempotency key, same on segment re-run; none in live runs
  readonly resolver: () => HostResolver; // only for externs returning a Future
}
export interface HostResolver {
  resolve(value: unknown): void; tryResolve(value: unknown): boolean; onCancel(cb: () => void): void;
}
```
Not transactional (§14): "If a segment is discarded, the effects of extern calls it made remain, and a re-run calls them again". Other outputs: an activation's `answers` (host call's result JSON, maybe in a later activation, `instances/host-answers.ts`), `finished.encoded` outcomes, `logs`, `HostReports.panicked`.

**Host-provided queues (§15.3 "Durable queues ... the host provides its own through extern declarations (§17.2)", §17.2, §20.1):** pure declarations, no runtime implementation (not found in runtime/stdlib). The host implements every function:

```ista
extern sendable struct Queue<T: Sendable>            # crosses as whatever JSON the host gives, e.g. 'orders'
extern shared struct Sent                             # disposable host type
extern fn dispose(self: Sent)                          # host learns a retraction
extern fn send<T: Encodable>(self: Queue<T>, msg: T)
extern fn _sendRevertible<T: Encodable>(self: Queue<T>, msg: T) -> Sent
extern live async fn receive<T: Decodable>(self: Queue<T>) -> T
ista fn sendRevertible<T: Encodable>(self: Queue<T>, msg: T) -> Revertible<T>: Revertible.holding(_sendRevertible(self, msg))
ista async fn next<T: Encodable & Decodable>(queue: Queue<T>) -> T: await runtime.delegate queue.receive()
```
Host keys (from `src/cli/commands/run-host.test.ts`): `'/pkg/main.orders()': () => 'orders'`, `'/pkg/main.receive(/pkg/main.Queue<T>)': (queue) => Promise<…>`. A `Queue<T>` value is sendable and Encodable, so it is the one addressable handle that may be captured by `spawn`, stored in snapshots, and passed to/from the host. Receiving needs a `delegate` job; in activation mode the activation stays open (waitsForHost) while a job pends, or is cut off by `signal` and re-run next time.

## 3. Spawning and externs

- Ista code spawns in its own store/world: `extern ista fn spawn<R>(f: sendable ista async fn() -> R) -> Instance<R>` (prelude), `runtime.isolate(f) -> Future<Result<T>, Ista>` (terminates on panic). Made at the parent's commit, named `<parent>/<n>`; "runs until it finishes by itself, on the version it started with" (§17.1). Live code makes contexts via `rt.call(key)` (`create` implied). Cross-host spawn: not found; needs a host extern (e.g. `extern fn openView(…)`) and the other host's `activate(name, {call, create: true})`.
- Extern declarations (§17.2): `extern fn` (unmarked, sync; callable from ista), `extern live fn` (live code only), `extern live async fn` (live future; host resolves; ista reaches it only via `runtime.delegate`); `ista`-marked or mark-generic externs are refused (5913). Constants: `extern name: Type`, bound as a zero-arg host function `'/pkg/main.limit': () => 1n`, read once per instance and pinned in its snapshot.
- Keys: `/pkg/<module>.<name>(<param types>)`; generic externs share one key with `T` spelled (`/pkg/main.receive(/pkg/main.Queue<T>)`).
- Binding: per host call (`HostEntry.externs`), `withHost` refuses keys the runtime owns (`reservedName`, e.g. `/std/time.now()`); a program's every declared extern must be bound or `Refusal('missingNatives')` (`src/runtime/run/externs.ts:259`) — hence the example's `refusingExterns`.
- Sync vs async in JS: an unmarked extern must return its JSON synchronously ("Anything else it gives back is its result"; a Promise doesn't fit JSON → panic). Only externs returning a Future may return a Promise or take `call.resolver()`.
- What crosses: JSON by declared type, ints as `bigint`; params `Encodable`, results/constants `Decodable` (§17.4). Never: function types ("A function type ... has no JSON form, so it never crosses"), non-sendable handles (Inbox, Slot, Future, Shared, WeakRef), `Instance<T>`, unions other than `T | None`/literal unions. Disposable host types (`extern shared struct` + `dispose`) cross only to their own host, keeping the host's JSON as identity. Generic externs: allowed over types (codecs closed per instance), not over marks.
- Values returned to a host again unchanged are the same frozen JS object (§17.4 *Stable references*), within one instance.

## 4. Browser

- `istalang/live` bundles with no Node built-in but `buffer` and `util` (avsc's), pinned by `src/live/browser-bundle.test.ts`; the same test pins the "host's tab" set: `runtime/host/index.ts`, `store.ts`, `stdlib/natives.ts`, `codec.ts`, `refusal.ts` → also only `buffer`, `util`. So the **durable host runtime runs in a browser today** (the current example's mirror does it over `memoryStore`). Cost: `istalang/runtime` ships codegen's emitter (it can deploy Definitions, compiled in process) — wishlist entry "A host runtime without the emitter".
- A localStorage store: implement the 5 sync `InstanceStore` methods; `instances()` needs a prefix scan or an index key; `writeSnapshots` atomic per batch is only best-effort with localStorage (no transactions); `readDefinition`/`writeDefinition` unused if the tab deploys the built module (`live.compiled`). IndexedDB (async) does not fit the sync seam. Size: `Budget.snapshotBytes` caps one snapshot.
- Snapshot: `snapshotFormat = defineFormat('istalang-snapshot', 11, body)` (`host/instances/snapshot/format.ts`), envelope `{format, version, body}` as canonical JSON text; body: `definition` (hash), `instance`, `lineage`, `status`, `serial`, `seed`, `sequence`, `spawned`, `crashEveryAwait`, `terminatesOnPanic`, `encoder?`, `objects`, `live`, `timers`, `watches`, `ready`, `invocations` (incl. host call ids), `contextConstants`, `bindings`. Written only by commits (`snapshotOf`, write.ts), restored by the world (`restore.ts`); no public write/restore API beyond the store seam: a host moves a snapshot by `store.readSnapshot(name)` / `store.writeSnapshots(new Map([[name, text]]))` (what bridge/mirror/index.ts does), valid only under the same program hash.

## 5. Time

- Ista: `extern fn now() -> Time` (segment start time, §14), `extern K fn at<K in Persistence>(time: Time) -> Future<Unit, K>`, `K fn delay<K>(duration) -> Future<Unit, K>` (`src/stdlib/time/time.ista`); native `context.futures.timer(ms)`. Timers are persisted (`timers: [{at, future}]`).
- Host seam: `Clock { now(): bigint; until(at: bigint, cancelled?: AbortSignal): Promise<void> }`; `realTime` works in Node and browsers (chunks waits past 2³¹−1 ms).
- Activation mode: activation fires what's due by `now`; result `state: {kind:'waiting', until, watching}` → the host must schedule the next activation at `until` and re-activate watchers of names in `ended` (§17.3 "Wake watchers"). No runtime index of who watches whom (host reads `inspect(x).state.watching`).
- Runtime.open/live mode: the world waits on `clock.until` itself (`host/world-driving.ts` `runUntil`); "The instances' timers fire only while a runtime is open".
- A schedule as a long-lived instance: yes, ordinary code (`while true: await time.at(next(now())); spawn job()`), every iteration a commit (§14 example `remindLater`). Caveat: "An instance's code is fixed for its whole lifetime" (§14 Versioning), so a forever-loop never moves to a new deploy.

## 6. Interface reading

`ista build [entry] --out <file> --interface <file> --const app [--start …]` (§17.3). Format `interfaceFormat = defineFormat('istalang-interface', 1, …)` (`src/definition/formats/interface.ts`, not a package export): `body.program` (hash), `packages`, `types.{read,write}`, `starts[]: {key, mark, async, parameters, result, location}`, `externs[]: {key, kind, mark, async, module, parameters, result, annotations, location}`, `constants[qualifiedName]: {type, schema, value, annotations, locations, held}`. A constant's `value` is its §17.4 JSON with **each function written as its start key** (`docs/arch/boundary.md` *Program interface*). Read as `iface.body.constants['/pkg/app.app'].value` (bridge/program/world.ts). With `--const` and no `--start`, the build's starts are only the constant's functions — hence the example's two builds (wishlist "One build for a program and its constants"). At run time: `runtime.keyOf(f) -> String?` (`src/stdlib/runtime/runtime.ista`, natives `src/runtime/run/start-keys.ts`), and `DeployedProgram.tables.starts` / `LiveProgram.starts`.

## 7. Two hosts linked by messages: what exists, what hurts

Exists:
- `HostCall.instance` routes an outgoing message by sender; `HostCall.effect` dedups re-run sends.
- Host call ids with answers persisted in the snapshot, delivered in whichever later activation the call ends (`instances/host-answers.ts`): request/response across activations without host state.
- Context constants + `deliver` starts = a per-instance mailbox addressable by name.
- Disposable host types: the host learns when ista code drops a handle (its `dispose` extern) — a "view closed" signal.
- Host queues (`extern sendable struct Queue<T>`): a JSON-addressable handle ista code can pass around.
- One runtime/store/externs code path for Node and browser (`createRuntime` bundles for a tab).

Hard:
- Two exclusive driving modes (§17.1 "A host serves a store either this way or by activating its contexts, never both at once"): activation (host writes timers, watcher wakes, leases) vs a live `main` holding `Runtime.open` (runtime drives timers/jobs, but host input only via live externs + `rt.call`, which can't reach spawned instances).
- `InstanceStore` is synchronous (no IndexedDB, no async DB without a cache).
- No host push into an instance except a call (each commits; no read-only call — wishlist).
- No cross-host spawn; snapshots are tied to one program hash, so both sides must deploy the same build.
- `rt.call` keys can't name spawned instances; activation can.

## 8. Duplication / awkward seams (byproduct)

1. Three start-request shapes: `LiveStart` (`function`, `name`), `StartRequest` (`function`, positional `name`), `runtime/program.ts` `Start` (`key`, `instance`); two end shapes (`LiveEnd` `unsettled` vs `InstanceState` `waiting`).
2. Host-facing types (`HostExterns`, `HostCall`, `Activation`, `InstanceState`, `Answer`, `ProgramInterface`) not exported; the example mirrors them (`NonNullable<LiveStart['externs']>`, hand-typed `InterfaceFile`), violating "derive, never mirror".
3. `istalang/live` can't persist (fresh `memoryStore` per start); persisting needs `istalang/runtime`, which ships the emitter.
4. Spawned instances: callable by `activate` (test `activate('p/1', …)`), refused by `rt.call` ("A context's key holds no '/'"), spec says "context" — one rule, two answers.
5. Activation mode makes each host re-implement the scheduler (`until`, `watching`, `ended`) that `runUntil` + `Clock` already implement for open runtimes.
6. Every declared extern must be bound per call (`missingNatives`), so hosts write refusing stubs (`refusingExterns`).
7. `directoryStore` (atomic disk store) lives in `src/cli/`, unexported; a Node host writes its own durable store.
