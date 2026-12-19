---
description: raw findings on carrying a hosted-app view between server and browser through the runtime's instance snapshot — what a snapshot holds and how it is encoded, measured diff sizes between consecutive commits, commit points and what a host observes, restoring a server snapshot in a browser, how input and actions reach an instance, single-writer vs both sides advancing; read before designing snapshot-based view sync
owner: tech-lead
status: active
last_updated: 2026-12-18
---

# Snapshot transfer for views: research

Read at `30e57fdee` (main). Evidence first; no design. "Not found" means I searched for it and it
isn't there.

**Precedent already in the example:** the browser already restores the server copy's *first* snapshot
into its own host runtime and then advances it from events
(`examples/hosted-app/bridge/client/tab.ts`, `tabRuntime().resume`:
`store.writeSnapshots(new Map([[instance, snapshot]]))`, then `program.activate(instance, {call: {start: world.build.doors.feed, …}})`).
The server takes that snapshot right after the activation that began the copy
(`bridge/server/copies.ts` `ended`: `copy.first = store.readSnapshot(copy.instance)`). The wire carries
it as `Opened{snapshot, instance, events}` (`bridge/wire.ts`). So "restore a server snapshot in a
browser" works today, once per copy; what is new is shipping state at every commit instead of events.

## 1. What a snapshot is

### Granularity

- **One snapshot per instance**, keyed by instance name (a context's key, or `<parent>/<n>` for a
  spawned one). `src/runtime/store.ts`: "An instance's snapshot is kept by the instance's name …
  Writing replaces the previous snapshot: a commit is one write of one snapshot".
- No per-world or per-segment unit: a world holds many residents, each committing its own
  snapshot; an activation batches its instances' latest snapshots into one `writeSnapshots` call
  (`src/runtime/host/entries/activation.ts`, class `Batch`: a `Map` per instance name, so only the
  **last** commit of each instance in that activation reaches the store).
- The Definition is **not** in the snapshot, only its hash (`body.definition: contentHashText`);
  the store keeps Definitions separately by hash (`InstanceStore.readDefinition/writeDefinition`).

### Shape (`src/runtime/host/instances/snapshot/format.ts`, `snapshotFormat`, version 11)

Envelope `{format: 'istalang-snapshot', version: 11, body}` (`defineFormat`,
`src/definition/formats/format.ts`). Body fields:

| field | what |
|---|---|
| `definition` | run tables' hash of the program |
| `instance`, `lineage` | name; ancestors nearest first |
| `status` | `active` / `panicked{message, trace, segmentStartedAt, replay?}` / `finished{outcome, encoded?}` / `terminated` |
| `serial` | next object id |
| `seed` (64 hex), `sequence` | random source secret and draws taken (also numbers effect keys) |
| `spawned` | count of children spawned (names `<name>/<n>`) |
| `crashEveryAwait`, `terminatesOnPanic`, `encoder?` | options; outcome codec closure |
| `objects[]` | heap objects by id, sorted by id (below) |
| `live[]` | executions not ended, in start order |
| `timers[]` | `{at: ms epoch, future}` |
| `watches[]` | `{future, instance}`: waits on another instance's end |
| `ready[]` | ready queue: `{execution, decision}` or `{call, arguments}` |
| `invocations[]` | calls into it still running: `{future, root, host?: {call: hostCallId, encoder}}` |
| `contextConstants[]` | `[name, value]`, extern constants pinned here (read once per instance) |
| `bindings[]` | test mocks (function slots) |

Object kinds (`object` union): `cell` (value, `valueCounted`, `counted`, `disposing?`), `future`
(`settled`, `value`, `waiting?: {waiters, arrived, disposed, awaited}` = the prelude's `_Waiters`
as values), `execution` (`future`, `function`, `parkedAt` label, `registers[]` incl. `&` references
`{cell, path}`, `closure?`, `parked`, `given[]`, `awaiting[]`, `transients?`), `endedCall`,
`weakReference` (`target?`, `whenDisposed?`), `resource` (host type: `type`, host JSON `payload`),
`node` (a composite reached more than once).

- **Heap objects / closures**: values are trees (`src/definition/values/on-disk.ts` `value`):
  `struct{type: typeId, fields: [...]}` (fields positional, declaration order, no names),
  `variant{type, variant: index, fields}`, `tuple`, `array`, `map{entries: [[k,v]…]}` in the map's
  own order, `closure{function: functionId, captures[], dictionary?}`, `extern{type, payload}`,
  `handle{object: id}`, ints as JSON integers, floats tagged `{kind:'float', value}`. Every type,
  function and dictionary is a numeric id into the Definition: a snapshot means nothing without it
  (format.ts header: "a snapshot means something only beside the Definition it names by hash").
- **Pending waits**: executions are frames-as-data parked at a `park` label; futures keep their
  prelude-level waiters. **Channels**: there is no runtime channel object; `Slot`/`Inbox` are
  prelude shared structs (cells + futures + weak references), so they persist as ordinary
  objects. **Timers**: `timers[]`. **Delegated jobs**: in the instance's `_jobs` context constant
  (`src/stdlib/runtime/runtime.ista` `shared struct _Jobs { queue: Inbox<_Work>, unanswered, taken, count, server, takenOver }`), each job a `sendable live async fn` closure.
- **Not written**: holder counts ("Holders are not written", write.ts; restore recounts,
  `holdings.ts`); log records ("no snapshot keeps" them, `src/runtime/instance-state.ts`); the
  host's externs; the clock.

### Encoding

- **Canonical JSON text**: `encodeJson` (`src/definition/formats/codec.ts`): "object keys sorted by
  UTF-16 code unit (the order RFC 8785 uses), no whitespace. Equal values therefore have one text".
  Integers exact (lossless-json), bigint-safe. Read side refuses duplicate keys and over-deep text.
- Arrays keep their order: `objects` sorted by id (write.ts `toSorted((a, b) => a.id - b.id)`),
  map entries in insertion order.
- Deterministic for equal state, yes. Byte cap: `Budget.snapshotBytes` (`src/runtime/host/binding.ts`)
  checked in `commits.ts` `withinBudget`.

### Id stability across snapshots

- **Run objects (cells, futures, executions, weak refs, resources)**: id = the instance's serial at
  creation (`Run.persisted()` → `serial: this.#objects`, `src/runtime/run/run.ts:414`), kept for the
  object's life and restored as-is. Stable while the object lives.
- **Shared nodes are renumbered every commit**: `sharingWriter` in write.ts:
  `const id = serial + nodes.size + 1;` — depends on the current serial and walk order, so every
  `node` gets a new id at each commit, and every handle to it changes. A composite also flips between
  inline tree and `node` object as its holder count crosses 1.
- **Measured** (scratch script over `npm run hosted-app:scenario`'s run, recording every
  `writeSnapshots` of the server store; dist and the leave build rebuilt from this checkout; a
  naive structural JSON diff keyed by `id` for `objects`):

  | copy | full snapshot | diff to previous |
  |---|---|---|
  | `page:leave:person-sara-7f3/1` #1..#5 | 21.6–26.2 KB | 11.3–25.4 KB (100–143 ops) |
  | `case-15/2` #1..#4 | 16.0–17.1 KB | 8.7–17.1 KB |
  | `page:team:h1/1` #1..#4 | 18.7–21.2 KB | 15.0–23.8 KB |

  First snapshot (before `Mount`) ≈ 6.4 KB. Object churn per commit, e.g. sara's page #3→#4:
  all 12 `node`s removed and 12 added under new ids, 5/5 weak references re-made, 2–3 futures
  re-made, 6 cells new, 15 cells changed, 21 unchanged; the one execution changes every commit
  (registers). Weak references and futures turn over at every wait (the inbox `receive`'s
  machinery). **So a generic JSON diff of consecutive raw snapshots is 40–100%+ of the full
  snapshot, not small**: the churn is node renumbering, per-wait prelude objects and frame
  registers, not view state.

### API to take and restore

- Public surface (`package.json` exports `./runtime`, `./store`, `./live`, …): **no** take/restore
  call. `istalang/runtime` exports only `createRuntime` and `Runtime` (`src/runtime/host/index.ts`);
  `snapshotFormat`/`Snapshot` are not exported.
- Take = read the store: `InstanceStore.readSnapshot(name): string | undefined` after a commit
  (what `copies.ts` does).
- Restore = write the store, then run: `store.writeSnapshots(new Map([[name, text]]))`, then
  `deployed.activate(name, …)` (or `retry`/`terminate`/`Runtime.open`). Every host call gets a fresh
  world (`entries/hosting.ts`), whose `Residents.held(name)` reads the store
  (`instances/residents.ts` `load` → `storedSnapshot` → `snapshotFormat.read`), then
  `DurableWorld.#committedRun` → `restore(run, committed, readBackCalls(...))`.
- Internal: `snapshotOf(run, written): Snapshot` (write.ts), `restore(run, snapshot, callAt)`
  (restore.ts), `snapshotFormat.read/write` (format.ts), `commit(resident, seams)` (commits.ts).
- Restore refuses: unknown format/version (`FormatError`), a Definition hash the runtime can't bind
  (`Refusal('unknownDefinition')`, index.ts `bind`), an object id not in the snapshot, an execution
  whose frame doesn't fit (`Refusal('snapshotMismatch')`, `fittingFrame`: async code entry, `parkedAt`
  is a park of it, register count). **Nothing checks values' types, closures' targets or captures
  against the program** beyond the zod schema.
- Caveat: a world that stays alive (live code holding `Runtime.open`) keeps residents in memory;
  "the store's text is written once, and never read back while it is resident" (resident.ts,
  `committed`). An outside store write is seen only by a *new* host call's world (activation).

## 2. When a snapshot is taken; what a host observes

- **Commit points**: every `await` in ista code commits (spec §14); the world commits a resident
  when its segment has nothing ready or a call parked (`commits.ts` `atCommit`:
  `run.idle || (run.executions.parkedSinceCommit && !run.queue.invoking)`), in
  `DurableWorld.#advanced`. `await runtime.commit()` commits without waiting. A panicked segment
  commits the pre-segment state plus the panic.
- Every commit writes; no "unchanged, skip" exists (spec allows "The runtime may skip a physical
  write that would change nothing observable"; not implemented — `commit` always calls
  `writeSnapshot`).
- **What a host can observe**:
  - The store seam: each `writeSnapshots(Map<name, text>)` is a commit (outside an activation) or an
    activation's batch of each instance's last commit. Wrapping the store is the only per-commit hook.
  - `Activation` result (activation.ts): `state` (`InstanceState`), `spawned`, `logs`, `answers` (host
    calls that ended), `waitingAt`, `ended`. Per activation, not per commit; carries no snapshot.
  - `HostReports.logs/panicked` (binding.ts) for worlds not advanced by the caller.
  - Externs the instance calls (the example's `views._report` is exactly an "I changed" callback).
  - **Not found**: any "instance state changed" event, commit listener or snapshot callback in the
    runtime API.

## 3. Server snapshot → browser (and back)

- **Works today server → browser** (tab.ts precedent above). Requirements found:
  - **Same program identity**: `snapshot.definition` must bind. A built module deployed with
    `deploy(world.build.live.compiled)` is known by its run-tables hash, the same as its Definition's
    ("A program's identity is its run tables' hash, a Definition's or a built module's alike",
    runtime.md). Both sides deploy the same `build/whole.js` in the example (`program/world.ts`
    `deploy`).
  - **Host runtime in the browser**, not `istalang/live`: `istalang/live`'s `program().start` runs a
    live start over a private `memoryStore()` (`src/runtime/program.ts` `startLive`) and exposes no
    activate/restore. The tab uses `istalang/runtime` + `istalang/store` + `istalang/stdlib`;
    `src/live/browser-bundle.test.ts` pins that bundle's Node needs to `buffer`, `util` (avsc), and
    notes the host runtime ships the emitter (it can compile Definitions in process).
  - **Natives**: `stdNatives` on both sides. **Externs**: bound per host call, never in the snapshot;
    the tab binds `refusingExterns` (throw) plus `views._report` (`program/world.ts`, tab.ts).
    Extern *constants* already read travel pinned in `contextConstants`; host resources travel as
    their JSON payload.
  - **Clock**: not in the snapshot except `timers[].at` and a panic's `segmentStartedAt`; each side
    uses its own clock (`activate({now})`).
  - **Seed + sequence travel**: both copies draw the same random values and the same effect keys for
    the same inputs (`random-draws.ts`, `run/capabilities.ts` effect keys).
  - **End watches**: a restored run re-asks the world for each `watches[]` entry
    (`Run.restored` → `EndWatches.watch` → `DurableWorld.watchEnd` → `Residents.watch`), which
    **throws `unknownInstance`** if the watched instance is neither in the browser's store nor being
    spawned. A view snapshot watching another instance's end can't be restored alone.
  - **Pending host calls**: an `invocations[].host` call is answered by whichever world finishes it
    (`host-answers.ts` `readBackCalls`), i.e. the browser's activation would report the server's
    call's answer.
  - **Pending delegated jobs**: they are in the snapshot (`_jobs`); an activation serves them with
    the program's job loop (`activation.ts` `servingJobs`) using *that side's* externs. In the
    browser that runs the job's live closure locally, hitting `refusingExterns` → a thrown error in
    the job's live run.
- **Browser → server**: mechanically the same (write text to the server store, activate). Not found:
  any authentication, integrity check or semantic validation of a snapshot. A snapshot is the whole
  instance including closures (`functionId` + captures) and `_jobs` entries; restore checks only
  schema, object-id closure and frame shape (§1). A browser-authored snapshot could therefore name
  any program function as a pending job closure, which the server's job loop runs with the
  server's externs. Views "hold no security concerns" holds only if the server never accepts a
  browser-written snapshot.

## 4. How input reaches an instance; actions from a view

Spec §17.3 (`docs/spec/17-programs-and-the-host/03-host-interface.md`): "Communication across this
boundary takes only four forms: the program calls an `extern fn`, the host resolves a live future
its extern gave, the host starts live code, or the host calls an ista function into a context it
activates, as live code would."

- **Into an instance**:
  - Host call into a context/instance: `deployed.activate(name, {call: {id, start, arguments, create?}})`
    (activation.ts `called` → `CallsInto.fromHost`); an ista start entry with JSON args. The example
    feeds every event this way (`doors.feed`).
  - Live code: `rt.call(key) f(args)` (`DurableWorld.call`; only a live run calls into a context:
    "Only a live run calls into a context, the call rule keeping ista code from its natives").
  - Spawn (`spawn f`), another instance's end (`inst.result()` watch), timers (`time.at/delay`).
  - Delegated job results: `_reply` into the instance via `_jobCall` (runtime.ista).
  - Not found: the host filling an ista instance's future directly ("No host fills an instance's
    future", boundary.md), or sending a message into an instance other than by a call.
- **From an instance outward**:
  - Sync unmarked `extern fn` (e.g. `views._report`, `_began`): runs inside the segment, not
    transactional, effect-keyed.
  - Async host work only through `runtime.delegate` jobs (spec §14), run by the job loop as live code
    after the commit, at least once.
  - Another context: ista code can't call `rt.call` (live only); it reaches others by spawn, end
    watches, or a job whose live code calls into a context.
- **Today's view actions**: queries run only on the server's copy (`views.ista` `case Fetch:` →
  `runtime.delegate(live async fn() -> json.Json: await run(viewer, arg))`); presses are decided by
  the server's copy (`case Press`); the browser copy only edits locally and posts events
  (`tab.ts` `edit/settle/press`). Not found: any runtime mechanism that forwards a browser instance's
  job or extern call to another runtime; a browser copy reaching a server action does it through
  the host (the tab posts, the server activates).

## 5. Ownership and concurrency

- **Runtime assumes one driver per instance and does not check it**: "A host serializes
  activations of one instance (a lease); the runtime doesn't check it" (activation.ts);
  boundary.md "One driver per instance … two host calls running one instance at once would each run
  it: the host serializes its calls per instance (a lease)".
- **No version / commit counter / CAS** in the snapshot or the store: `writeSnapshots` replaces;
  `serial`, `sequence`, `spawned` grow monotonically but are not compared on write. Not found: any
  optimistic-concurrency check.
- **What conflicts if both sides advance**:
  - Object ids: both allocate from the same `serial`, so two divergent histories reuse the same ids
    for different objects; no merge is possible at the object level.
  - Random draws and effect keys: same `seed`/`sequence` → both sides make the same draws and key
    their extern calls alike, so a server deduping by effect key would treat the browser's call as
    the same effect.
  - Spawned names `<name>/<n>` from the shared `spawned` count collide.
  - Pending jobs/host calls would be served/answered by both.
  - Last writer wins at the store.
- Today's example is already single-writer for the authority (server copy decides presses, runs
  queries) with a **second divergent copy** in the browser kept in step by replaying the same
  events; the two copies are independent instances with the same name in two stores.
- Snapshot transfer where one side runs and the other restores what it committed is the shape
  the runtime assumes: one driver, the other reading the store.

## Duplication, drift, dead code passed

- **Example duplication**: `feed` exists twice — `bridge/client/tab.ts` (`tabRuntime().feed`) and
  `bridge/server/copies.ts` (`feed`): both activate the copy with `world.build.doors.feed`, collect
  `_report` calls, and `mergedReports`. They differ only in where reports are collected and the
  externs bound.
- **Doc drift**: `docs/work/hosted-app/design.md` lays out `host/wire.ts`, `host/server/`,
  `host/client/`, `appkit/renderer/`; the code is `bridge/…` and `platform/…`.
  `src/live/browser-bundle.test.ts`'s banner cites `examples/hosted-app/host/client/` (now
  `bridge/client/`).
- **Naming**: two unrelated `statusOf` functions on the commit path, `commits.ts` (end → status)
  and `snapshot/write.ts` (status → persisted status).
- **Spec vs code**: §14's permission to skip a write that changes nothing is not used; every commit
  writes.
- No dead runtime code found on the paths read.

## Follow-up

### F1. Is one view instance (`serve` copy) a closed transfer unit?

Mostly yes. Evidence from the ista code (`appkit/views.ista`, `appkit/pages.ista`, `appkit/hooks.ista`)
and from the scenario's copy snapshots (5 copies: `page:leave:person-sara-7f3/1`, `case-15/1`, `case-15/2`,
`page:team:h1/1`, `case-51/1`):

- **Spawned with copies of its arguments, nothing shared:** `create`'s `begin` does
  `_ = spawn serve(key, viewer, view, opened)` (views.ista), and pages do
  `_ = spawn views.serve<P, Never>(key, viewer, view, props)` (pages.ista:30). Spawn copies the
  lambda's captures (spec §17.1). The `Instance` handle is dropped (`_ =`), so no instance watches the
  copy's end.
- **Its own channel:** `serve` makes `Inbox.create<Event>()` and keeps it in its own context constant
  `_copy` (`ista const _copy = new _Copy{}`). The showing context's `_Door` (with its `acts` inbox)
  stays in the showing context; the copy never references it.
- **Measured edges** (each copy's second-to-last snapshot): `watches: []`, `timers: 0`, `resources: 0`,
  `ready: 0`, `invocations: [{root: true}]` only (no host call pending at commit),
  `contextConstants: ["/lib/appkit/views._copy", "/std/runtime._jobs"]`, `lineage: [<showing context>]`,
  `encoder: {kind: 'entry', function: 145}`.
- **What crosses its edge:**
  - In: one host call door, `ista fn feed(events: Array<Event>) -> Bool` (views.ista), which sends
    each event to the copy's inbox. Every input (Props, Mount, Edit, Answer, Fetch, Press, Redraw,
    Close) arrives this way.
  - Out, sync externs: `_began(view, person, runtime.id())` once, and `_report(view, person, report)`
    once per loop iteration (views.ista). Both are unmarked externs that run inside the segment and take
    an effect key.
  - Out, delegated jobs: only on `case Fetch:`. For each `(cached, need)` in `mounted.hooks.needs()`,
    `runtime.delegate(live async fn() -> json.Json: await run(viewer, arg))`, where `run` is
    `mounted.hooks.runner(need.run)`. That is the wrapper `hooks.ista` `query` stores in
    `here->runners[name]`, a `live async fn(Viewer, Json) -> Json` decoding `X`, calling the query's
    top-level `run` (e.g. `leave/data/balances.ista` `live async fn findBalances(viewer, search)`) and
    encoding `R`. Arguments: the copy's own `viewer` plus the query's JSON `arg`. The job closure goes
    into `_jobs` and is served by the job loop of whichever side activates the copy.
  - Presses: decided in the copy (`mounted.press(path)`), reported as `Pressed.Respond(json)` or
    `Pressed.Call(run, arg)`. `Call` carries a start key (`runtime.keyOf(call)`, kit/button.ista) for
    the host to run in a new context. The copy runs no action itself.
  - Program identity: function, type and dictionary ids in closures (`view`, runners) and `encoder`
    tie the snapshot to the Definition hash.
- **`lineage`** names the parent. At run time it only matters for test function slots
  (`World.runOf` walks the spawn chain for bindings, runtime.md "Function slots").
- **Conclusion from the evidence:** with no Fetch or Press fed, the copy references nothing outside
  itself but two host externs and its own inbox door. Fetch makes delegated jobs whose closures
  reach server data externs (`/lib/appkit/_store.findRows` etc. via the query function). That is
  the one edge that must stay on the server's side.

### F2. How new props reach a view instance

Not a spawn argument after the first time, and not a slot shared with the showing context. It goes
through the host:

1. Initial props are a spawn argument (`begin(viewer, clone(open->props))` → `spawn serve(..., opened)`;
   pages: the `props` given to `openPage`).
2. Later, in the showing context, `Shown.update(title, props)` (views.ista) stores
   `open->props = clone(given)` in the `_Door` and calls the extern `_update(self->key, title, given)`.
3. The host's `_update` (`bridge/server/core.ts:102`) records
   `state.pushed.push({view: key, push: {_type: 'Props', props}})`. `deliverPushes`
   (`bridge/server/copies.ts`) then feeds `Props` to every server copy (host call `feed`) and to every
   listener (the tab, which feeds its own copy).
4. Pages: on each visit the host runs the page's live `load` and, when the copy already existed, hands
   it `{_type: 'Props', props}` ahead of `Mount`/`Redraw` (`bridge/server/door.ts` `opening` /
   `postOpen`).
5. In the copy, `case Props(given): mounted = drawing.mount(view, _decoded<P>(given), mounted.hooks.values())`.

### F3. A read-only call into a restored instance

- **Not found: any read-only entry that runs code.** A host call is `activate(name, {call})`
  (activation.ts `called` → `CallsInto.fromHost`). It becomes an invocation, and the call's arrival is
  an input of a segment (`Run.onArrivalTaken` → `resident.inputs`). `DurableWorld.#advanced` then
  commits once the segment is `atCommit`, and `commit` always writes. This holds for a plain
  (non-async) `ista fn` like `feed` too: answered at once, still committed.
- **What changes, even when nothing observable does:**
  - `serial` grows by every run object the call makes (the invocation's future, plus whatever the code
    allocates; a redraw makes new shared structs: `drawing.ista` `_now` does `new Drawing{}`,
    `new Shared<…>{}`).
  - `sequence` grows by one per host extern call (`run/capabilities.ts`
    `effectKeyOf` = `` `${instance.name}#${instance.nextInSequence()}` ``, drawn for every host extern
    call in `host-natives.ts:140`). A `Redraw` calls `_report` once, so +1.
  - `Redraw` also resets the copy's `_drawn` (`patches(all: true)` sets `self._drawn->value = now`) and
    sets `report.draft`.
  - Measured: `/sequence` and `/serial` differ in every consecutive pair.
- **Read-only entries that run nothing:** `Runtime.inspect(instance)` → `{state, waitingAt}`, and
  `Runtime.programOf(instance)` (`entries/instance-calls.ts`, `standing.ts` `committedInspection`). They
  read the last commit from the store. Neither gives the drawing.
- **`activate(name)` with no `call`** on a restored, idle instance: `#advanced` starts a segment only if
  `!run.executions.parkedSinceCommit && resident.inputs.length === 0 && !run.idle`. With nothing ready
  and no timer due, nothing runs, nothing commits, and `Batch.write` writes nothing. It still produces
  no drawing.
- The drawing sits in the snapshot (the `_drawn` cell, `Map<String, Json>`). Reading it there means
  decoding a value by the Definition's type ids. There is no API for that (`snapshotFormat` and
  `Snapshot` are not exported).

### F4. Churn: fixable in the writer, inherent to the run, what remains

Second measurement: the same scenario's server-store writes, each snapshot passed through a
canonicalizer before diffing (scratch only, no tracked code):

- run objects renumbered in first-reach order from the roots (context constants, live, timers, watches,
  ready, invocations, bindings, status), fields walked in a fixed order;
- shared nodes named by a hash of their renamed content;
- `serial` dropped.

Diff = the same naive structural diff (objects keyed by id; arrays replaced wholesale when their length
changes).

| copy, pair | full | raw diff (§1) | canonical diff |
|---|---|---|---|
| `case-15/2` #1→#2, #2→#3, #3→#4 | 16.2–17.1 KB | 8.7–9.5 KB | **2.7, 1.8, 2.5 KB** |
| `case-51/1` #3→#4 | 18.4 KB | — | **2.2 KB** |
| `page:leave:…/1` #4→#5 | 26.2 KB | 13.1 KB | **3.3 KB** |
| `page:team:h1/1` #1→#2..#3→#4 | 18.7–21.2 KB | 15.0–16.1 KB | **4.6–7.6 KB** |
| `page:leave:…/1` #1→#2..#3→#4 | 22.1–25.3 KB | 11.3–25.4 KB | 15.5–19.0 KB |
| `case-51/1` #4→#5..#6→#7 | 13.3–14.0 KB | — | 8.4–11.6 KB |

Each row is one activation's last commit (a batch of events), not a single event.

Breakdown of what remains (bytes by op:kind, canonical):

- **small commits** (1.8–3.3 KB): `replace:cell` 0.5–1.3 KB, `replace:execution` 0.26–1.3 KB,
  `add/remove:node` 0.3–0.75 KB, `sequence` 45 B;
- **large commits**: `replace:cell` 5–11.6 KB, `add:cell` 1–4 KB, futures and weak refs 0.4–1.2 KB,
  `replace:execution` 0.3–1.3 KB.

Classified:

- **Fixable in the snapshot writer alone:**
  - Shared-node ids: `write.ts` `sharingWriter`'s `serial + nodes.size + 1`. Content-addressed or
    reach-ordered names make unchanged nodes diff to nothing. Restore only needs node ids to be
    consistent (`writtenNodes` maps them; nodes don't survive as ids after restore).
  - `serial` noise: derivable as max id + 1, or left out of the diff.
- **Fixable by renumbering run objects, but not in the writer alone:** reach-order ids make a future,
  weak reference or cell re-made at the same structural place keep its predecessor's id. Inside the
  runtime that breaks id-keyed bookkeeping across a commit:
  - `Resident.callsAtCommit` (keyed by `future.object`);
  - `readBackCalls(future id)`;
  - `Arrivals.succeededBy`, whose turns land "on the object of the same id its snapshot read back".

  As a pure transform of the snapshot text applied for transfer only, it needs nothing from the runtime:
  the receiver restores into a fresh run, and restore accepts any consistent id assignment with
  `serial` above every id (restore.ts `madeObjects`/`readingOf`; the only check is that ids resolve).
  The cost is that reach-order numbering cascades: one object inserted early renumbers everything
  after it. That is visible in the large rows, where the number of waits or allocations changed
  between commits.
- **Inherent to the run or program** (content really changes, not just ids):
  - New futures, weak refs and `_Waiters` per wait (prelude `receive`/`select` machinery).
  - New shared structs per redraw (`drawing.ista` `_now`: `new Drawing{}`, `new Shared{}`), so `add:cell`
    for every redraw that changes their count.
  - Frame registers: `replace:execution` every commit; the writer writes every register, dead ones
    included. Clearing dead registers at a park would need liveness from lowering/codegen. Not found:
    any per-park register liveness in the run tables used by the writer.
  - `sequence` +1 per `_report`.
  - The real view state: the `_drawn` map, the hooks' values and results, `report`.
- **Diff-algorithm share:** maps are entry arrays and arrays are replaced wholesale here when their
  length changes. That accounts for much of the large `replace:cell` bytes (e.g. `_drawn` gaining or
  losing a path). An LCS/array-aware JSON diff would shrink them; not measured.

**Estimate for one edit:** with node ids fixed in the writer and transfer-time reach-order
renumbering, a single-event commit on these views diffs to roughly **1.8–3.5 KB** (≈ 10–20% of a 16–26
KB snapshot) with this naive diff. Of that, about 0.3–1.3 KB is frame registers, about 45 B the draw
counter, and the rest view state plus re-made wait objects. Commits where the redraw or wait structure
changes stay at 5–19 KB. For comparison, today's wire carries an `Edit` event as
`{_type, key, path, value}` JSON (`scenario/counting.ts` counts events' JSON text); its size was not
measured here.
