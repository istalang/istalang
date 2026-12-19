---
description: the rewrite of examples/hosted-app as one small execution host that runs ista instances the same way on the server and in the browser, linked only by messages — final state (layout, contract, host API, wire, appkit, platform, what is deleted, how it is checked). Read before building or reviewing the rewrite; it replaces design.md §3–4 and sync-design.md
owner: hosted-app
status: active
applies_to: examples/hosted-app
last_verified: 2026-12-19
last_updated: 2026-12-19
tags: [hosted-app, design, host, messaging, appkit, contract]
---

# hosted-app rewritten: one host, linked by messages

This is the final state to build, not the steps. It replaces `design.md` §3–4 and `sync-design.md`
whole. Evidence for every claim about today's code is in `research/runtime-host-capabilities.md`,
`research/ista-side-today.md` and `research/ts-side-today.md`.

**The goal that decides every trade-off: the TypeScript outside `platform/` is as small as it can
be.** Whatever can be ista is ista; whatever the runtime already does, the host does not redo.

## 1. The model in one page

- **One host.** `host/` runs compiled ista instances over a store. The server and the browser run
  the same host code; they differ only in the store (disk, localStorage), the link end, and the
  externs the platform binds.
- **A process** (a service, a page, a schedule's run) is an ista context on the server.
- **A view** is an instance its process *spawns* with the language's own `spawn`, which then *moves*:
  its first segment runs on the server, it asks the host to run it at a person (`runAt`), and from
  its first commit on it only ever runs in that person's browsers. What moves is its snapshot, the
  same text the runtime persists to resume it. Nothing else of a view crosses: no door, no
  document, no diff, no version.
- **Messages are the only link.** An instance sends `send(to, body)`; the host delivers it to the
  instance named `to`: locally, or over the link when that instance runs on the other side. A view
  and its process talk this way and no other way. The page's renderer is one more peer (`screen`).
- **A view reaches the server through its process alone.** Its buttons' responses, its buttons'
  calls and its queries are all messages to the process that showed it; the process answers, and
  sends new props. The process lists which functions each view may call; the host knows none of
  this.
- **The host enforces nothing but identity.** A message from a browser is stamped with the
  session's person, and may only come from a view shown to that person and go to that view's
  process. Roles are checked in ista; the platform reads `who` only to filter what it lists.
- **View state lives in the browser.** A browser keeps its view instances in localStorage, so a
  half-filled form survives a reload there. The server keeps only each view's first snapshot, to
  hand to a browser that doesn't have it.

```
 server                                              browser (one person)
 ┌──────────────────────────────┐                   ┌──────────────────────────────┐
 │ platform (mock)              │                   │ platform (React page)        │
 │  people, tables, listings    │                   │  renderer = endpoint "screen"│
 ├──────────────────────────────┤                   ├──────────────────────────────┤
 │ host: contexts               │   link: frames    │ host: view instances         │
 │  service / page / schedule ──┼── Moved, Message ─┼─▶ view  ⇄ "screen"           │
 │  disk store                  │◀── Message ───────┼── localStorage store         │
 └──────────────────────────────┘                   └──────────────────────────────┘
```

## 2. Layout

```
examples/hosted-app/
  ista/                 every .ista file
    contract/           package /lib/contract: what the host and platform rely on (§3)
    appkit/             package /lib/appkit: the library apps are written with (§6)
    leave/              the app (§7)
  host/                 the execution host and its link (§4, §5). No app, appkit or platform word.
  platform/             mocks and the page (§8): people, sessions, tables, listings, React
  scenario/             the leave story run in process, for tests
  server.ts  main.tsx  prepare.ts  index.html  README.md
```

Deleted whole: `bridge/`, `stubapp/`, `stubkit/`, `second-app.slow.test.ts`, `appkit/views.ista`,
`appkit/pages.ista`, `appkit/hooks.ista` (split, §6), `appkit/ui.ista` (a barrel), `appkit/lookup.ista`,
`contract/views.ista`, `contract/places.ista`.

Imports point one way: `platform → host → istalang/*`; `host` imports nothing of `platform`;
`leave → appkit → contract`; `contract` imports only `/std`.

## 3. The contract (`ista/contract/`)

Everything the host or the platform reads, calls or binds, and nothing else. Target: under 150 code
lines for the package, the schedule times (about 70 of them, moved from appkit) included. A type
only appkit's two halves use between themselves does not belong here.

### `app.ista`: what an app declares

```ista
enum Who<R> { Everyone, Roles(roles: Array<R>) }
struct RoleInfo { title: String }

# A page in the app's navigation: a process the platform starts once per person, on their first
# visit, in the context `page:<app page>:<person>`. It shows its view and serves it for good.
struct Page<R> { title: String, who: Who<R> = Everyone, run: ista async fn(Viewer) }

# A service a person starts from the platform's list of services, in a new context each time. It
# takes no arguments: what it needs it asks for in a view.
struct Service<R> { title: String, description: String, who: Who<R> = Everyone, run: ista async fn(Viewer) }

struct Schedule { when: When, run: ista async fn(Time) }

struct App<R, Pages, Services, Schedules>:
  title: String
  summary: String
  roles: fn(R) -> RoleInfo
  pages: Pages
  services: Services
  schedules: Schedules
  # Wiring the host starts by key. An app never writes these two: the defaults are the contract's.
  deliver: ista async fn(Message) = deliver  # mailbox.ista
  keep: ista async fn(String, When) = keep   # schedules.ista
```

`who` is for listing only: the platform lists a page or service to the people it admits, and
enforces nothing with it. A process that must refuse a person checks `holds` (people.ista) itself.

An app's `app.ista` fills `title`, `summary`, `roles`, `pages`, `services`, `schedules` and nothing
else (§7). `rules`, `views`, `queries`, `Page.open`, `Page.load`, `Action<A, Res>` are gone.

### `mailbox.ista`: messages

```ista
# What an instance receives. `by` is the person whose browser sent it, stamped by the server's
# host; none for a message from the same side.
struct Message { from: String, by: PersonId? = none, body: Json }

# Sends `body` to the instance or endpoint named `to` (§4 routing). Delivered after the segment commits.
extern fn send(to: String, body: Json)

# Moves the calling instance to `person`'s browsers from its next commit on, listed as `listing`.
# Only a spawned instance may call it, once; its parent is the instance that spawned it.
extern fn runAt(person: PersonId, listing: Listing)

# Ends the moved instance `view`: off its person's listing, dropped by their browsers. Only its
# parent may call it.
extern fn retire(view: String)

struct Listing { title: String, place: Place }
enum Place { Here, Todo(due: Time? = none), Following }

shared struct _Box { queue: Inbox<Message>, taken: (ista async fn(Message) -> Bool)? = none }
ista const _box = new _Box{queue: Inbox.create<Message>()}

# The one start the host calls to deliver a message (App.deliver), each delivery an invocation of
# its own. A library may take messages before they queue (`intercept`): one that returns true is
# handled in that invocation, which may await, with no waiter. The host ignores the call's answer.
ista async fn deliver(message: Message): …
ista fn intercept(taken: ista async fn(Message) -> Bool): …
ista fn receive() -> Future<Message, Ista>: _box->queue.receive()
```

`Place.Here` is where the process was started: the chat of a service, the pane of a page.

### `screen.ista`: a view and the renderer

The component format and the two messages a view and the platform's renderer exchange. The
renderer is the endpoint named `"screen"` in the browser's host.

```ista
enum Tone { … }            # as today
enum Node { … }            # as today, one variant per widget, minus `Closed`
type Drawing = Map<String, Node>      # nodes by path

enum Input { Opened, Event(node: String, value: Json) }     # screen → view
struct Output { drawing: Drawing, refused: String? = none } # view → screen
```

`Opened` is sent when a pane mounts a view and again whenever the link reconnects; a view answers
every input with one `Output`.

### `people.ista`

```ista
type PersonId = String
struct Person { id: PersonId, name: String }
struct Viewer { person: Person, lang: String }
extern fn holds<R: Encodable>(person: PersonId, role: R) -> Bool
extern fn membersOf<R: Encodable>(role: R) -> Array<Viewer>
extern fn viewerOf(person: PersonId) -> Viewer
extern fn notify(person: PersonId, text: String)   # a line in the person's notices
```

`PersonRoles`, `Audience`, `Reached`, `Remind` leave the contract: audiences and reminders are
appkit's logic over these three externs.

### `schedules.ista`

`When`, `At`, `Month`, `Weekday` as today, `occursAfter(when, zone, after) -> Time?` and its helpers
moved here from `appkit/app.ista` (what `When` means is the contract's), an extern constant
`zone: Zone`, and:

```ista
struct Due { schedule: String, at: Time }
# Sleeps to each time `when` falls on and tells the platform, for good.
ista async fn keep(schedule: String, when: When):
  while true:
    const at = occursAfter(when, zone, now()) ?? return
    await time.at(at)
    send("schedules", json.encode(Due{schedule, at}))
```

The platform starts `keep` once per schedule at install and starts the schedule's `run` on every
`Due` (§8). No TypeScript computes a time.

### `tables.ista`

Today's `store.ista`, cut to what is used: `Table<R>`, `Row<R>`, `RowId`, `Query<R>` with `Cond {
field, value }` (equality only), `Patch<R>`, `Change`, and the externs `findRows`, `insertRow`,
`updateRow`. `Linked` and `Op` go.

### The extern list, closed

| Extern | Bound by | In the browser |
|---|---|---|
| `send` | host | bound |
| `runAt`, `retire` | host | refused |
| `holds`, `membersOf`, `viewerOf`, `notify`, `zone` | platform | refused |
| `findRows`, `insertRow`, `updateRow` | platform | refused |
| an app's own extern constants (`balances`, `settings`) | platform | refused (a view takes its data as props; host/probe.slow.test.ts shows a view that reads none runs) |

"Refused" means bound to a function that throws naming the extern's key; the host does this for
every key the build declares that it was given no function for, in one place (`host/externs.ts`). A
host extern that throws fails the activation calling it: nothing of it commits, the failure is
reported, and the instance stays where it last committed. `runAt` and `retire` are refused on a host
with no `Moving` (a browser's).

## 4. The host (`host/`)

### API

```ts
// host/host.ts
export interface HostOptions {
  readonly build: Build;                 // host/build.ts: the built module and its `app` constant
  readonly store: InstanceStore;         // istalang/store
  readonly clock: Clock;                 // istalang/clock
  readonly seed: Uint8Array;
  readonly externs: HostExterns;         // the platform's; the host adds send, runAt, retire
  readonly link: Link;                   // §5
  readonly failed: (instance: string, message: string) => void;
}

export interface Host {
  /** The `const app` value of the build, functions as start keys. */
  readonly app: Readonly<Record<string, unknown>>;
  /** Runs the start `key` in the context `name`, made if new; resolves once its activation ran. */
  readonly start: (name: string, key: string, args: readonly unknown[]) => Promise<void>;
  /** Routes one envelope (see Routing). */
  readonly send: (envelope: Envelope) => void;
  /** Registers an endpoint: envelopes sent to `address` reach `handler`. Gives its removal. */
  readonly listen: (address: string, handler: (envelope: Envelope) => void) => () => void;
  /** Whether the store holds the instance. */
  readonly has: (name: string) => boolean;
  /** Resolves once no activation runs and nothing is queued. Tests and the scenario wait on it. */
  readonly idle: () => Promise<void>;
}
export function createHost(options: HostOptions): Host;
```

That is the whole surface. The platform never touches the runtime, the store or a snapshot.

### Driving

The host drives its store by activations (`DeployedProgram.activate`), never a live `Runtime.open`:
only an activation can call a start in a spawned instance by name, which is how a message reaches a
view (research §2, §7).

- **Deliver** = `activate(to, { call: { id, start: app.deliver, arguments: [message], create: false } })`.
- **Start** = `activate(name, { call: { id, start: key, arguments, create: true } })`.
- **One activation at a time, host-wide** (`host/turns.ts`): an activation of a parent runs what it
  spawns, so two never race over one instance, with no lease per instance.
- **After each activation**, in this order:
  1. take what its externs queued (below) and apply it;
  2. for the activated instance and every name in `spawned`: if its state is `waiting` with an
     `until`, arm one timer on the clock that activates it then (replacing an earlier one);
  3. for every name in `ended`: activate each instance whose state watches it.
- **At creation**: for every instance in the store that is not moved, read `inspect(name).state` and
  arm its timer, so work persisted before a restart resumes.
- The watch index (who watches whom) is a map in memory rebuilt from `inspect` at creation and
  after each activation of the instances it touched; it is derived, never stored.
- A panic the runtime reports goes to `failed`; the host keeps running.

### Externs and the outbox

An extern runs inside an activation and is not transactional (§14 of the spec). Each host extern
decides its rule at the call, refusing (throwing) a broken one there, and *records* what an allowed
one does into the activation's outbox, each effect naming its instance; the host runs the outbox
once the activation's commits are written, but the effects of an instance whose committed state is
`panicked`: a panicking segment never happened (§14), and the host can't tell that instance's
committed segments of the activation from the panicking one, so it drops them all. Accepted: a
panicked instance is frozen for good (spec §12), so what it sent just before is from code already
broken, and messages are at most once across failures anyway (the crash limit below). Dropping only
the panicking segment's needs the runtime to say which segment panicked.

| Extern | Refused at the call when | Done after commit |
|---|---|---|
| `send(to, body)` | never | `host.send({to, from: call.instance, body})` |
| `runAt(person, listing)` | the caller is a context (no `/`), or it already ran at a person | `moving.moved({name, parent, person, listing})`; the instance is *moved* from now on |
| `retire(view)` | the caller isn't the view's parent | `moving.retired(view)` |

`parent` is the name with its last `/<n>` removed (the runtime's naming of spawned instances).

Known limit, stated in the host's banner: a crash between writing an activation's commits and
applying its outbox loses that outbox (messages are at most once across a crash). Fixing it needs
the outbox in the commit, which is the runtime's to offer.

Activations run one at a time, so an outbox is the running activation's alone.

### Routing (`host.send`)

1. an endpoint is registered under `to` → call it;
2. the store holds `to` and it is not moved → deliver;
3. otherwise → `link.carry(envelope)`.

A moved instance is one the link says runs elsewhere (`link.runsElsewhere(name)`); the server's
host never activates it. In the browser nothing is moved, so every view is delivered locally and
everything else goes up the link. An envelope nothing takes is reported to `failed` and dropped.

### Files

| File | Holds | Target lines | Built (P6) |
|---|---|---|---|
| `host/host.ts` | `createHost`: deploy, activating, routing, endpoints | 150, with the next two | 108 |
| `host/turns.ts` | activations one at a time, and `idle` | | 16 |
| `host/waking.ts` | timers and watchers, from committed states | | 44 |
| `host/externs.ts` | the three host externs and their rules, the outbox, refusing every unbound key | 40 | 82 |
| `host/build.ts` | `Build`, read from a build's module and interface | 45, with the next | 16 |
| `host/node.ts` | building an app and loading its build on Node | | 23 |
| `host/local-storage-store.ts` | `InstanceStore` over `localStorage`, prefixed by build and person | 30 | 24 |
| `host/link/link.ts` | `Link`, `Moving`, `Envelope`, `ViewRecord`, `Frame` | 30 | 29 |
| `host/link/server.ts` | the server's end: records, browsers, parsing and stamping what comes up (§5) | 90 | 100 |
| `host/link/browser.ts` | the browser's end: adopting, forgetting, carrying (§5) | 50 | 57 |
| `host/link/http.ts` | SSE down and POST up, both ends, robust to bad bodies and failed posts | 80 | 105 |

About 515 lines, against the bridge's 1,135. P6 built 604 (non-test lines that are neither blank
nor comment): over the target, which the plan's size rule leaves to the human. The overrun is the
lint's 50 lines per function (`turns.ts` and `waking.ts` out of `host.ts`), the rules decided at
the call with the panicked-effect drop (`externs.ts`), and the HTTP boundary's robustness (parsed
bodies, failed posts reported, refused streams reopened).

The Node disk store is the toolchain's `directoryStore`, exported as `istalang/directory-store`;
`docs/arch/boundary.md` and `docs/reuse/runtime-and-persistence.md` say so. That is the only
toolchain change. The runtime's host types are derived from `istalang/runtime`'s exported `Runtime`
(`ReturnType<Runtime['deploy']>` and the like), not exported again: no mirror, and no re-export
the codebase's rules forbid.

A build is one `ista build app.ista --const app --interface …`: its starts are the constant's
functions and what they reach, which is all a host starts.

## 5. The link (`host/link/`)

```ts
export interface ViewRecord { readonly name: string; readonly parent: string; readonly person: string; readonly listing: unknown }

/** What a host asks of its link. */
export interface Link {
  readonly carry: (envelope: Envelope) => void;
  readonly moving?: Moving;                            // the server's alone
}
export interface Moving {
  readonly moved: (record: ViewRecord) => void;
  readonly retired: (name: string) => void;
  readonly runsElsewhere: (name: string) => boolean;
}

/** Down to a browser; only bare envelopes go up. */
export type Frame =
  | { kind: 'views'; views: readonly Moved[] }   // on connect: all of the person's
  | { kind: 'moved'; view: Moved }
  | { kind: 'retired'; name: string }
  | { kind: 'message'; envelope: Envelope };
// Moved = ViewRecord & { snapshot: string }
```

Moving views is a capability the server's link has and a browser's lacks, not a method a browser
implements to fail: a host given no `Moving` refuses `runAt` and `retire` like any unbound extern.

### The server's end

- Keeps the **records**: every moved view, by name. They are persisted through a small seam
  `Records { get(name), put(record), all() }` that the composition root gives it (a JSON file
  beside the store on Node, memory in tests). A view's first snapshot is not copied: it stays in
  the host's store under the view's name, which the server never activates.
- **A retired view keeps its record, marked `retired`**: the store can't forget an instance, so the
  mark is what keeps the host from ever running its stored snapshot (`runsElsewhere`).
- `connect(person, browser)`: the platform calls this once it knows whose browser it is. The link
  sends `views` (the person's live records, each with its stored snapshot) and keeps the browser
  until the removal it gives is called. `received(person, sent)` takes what a browser sent up:
  parsed as an envelope (zod) or reported, never thrown on.
- `moved` → store the record, send `moved` to the person's browsers.
- `retired` → mark the record, send `retired` to the person's browsers.
- `carry(envelope)` (process → view) → send `message` to the channels of the record's person. A
  view nobody has open gets nothing; it asks again when opened (§6).
- A message from a browser (view → process) is accepted only if `from` names a live record
  of the browser's person and `to` is that record's `parent`; then it is stamped `by = person` and
  handed to `host.send`. Anything else is dropped and reported.
- `views(person)` gives the person's records, for the platform's listings.

### The browser's end

- It writes its own store, a `ForgettingStore` (`InstanceStore` plus `forget`): `views` → adopt
  every view the store lacks, forget every stored instance the list lacks (retired while away);
  `moved` → adopt; `retired` → forget.
- `message` → `host.send(envelope)` (it names a local view).
- `carry` → send `message` up.
- Exposes `views()` and `subscribe(listener)`: the person's records, for the page's lists; a
  listener is called on every `views` frame too, so open panes send `Opened` again on reconnect.
- The localStorage store's keys are prefixed by the build's hash and the person, so a new build
  starts empty and the link fills it again from the server: no snapshot of another build is read.

### HTTP

`serveLink(link, base, personOf)` answers `GET <base>` with an SSE stream of frames down and takes
one message up per `POST <base>` (a body that isn't JSON is answered 400, decoded whole however it
is chunked); `linkOverHttp({ url, session, received, stopped, broke })` is the
browser's end, its `session` (a cookie or header) on every request, reopening a stream that ended or
was refused, and reporting a failed post (`broke`) without stopping the ones after it.
The platform's session mock names the person of a request (`personOf`); the link never reads a
person from a frame. Tests and the scenario join the two ends in memory instead.

## 6. appkit (`ista/appkit/`), by feature

```
appkit/
  reactive/    computed.ista (as is), state.ista (state, State, Bind, bind, Reactive, valueOf, the mount scope)
  components/  component.ista (Component, Node<E>, Canvas, Pressable, Children, flatten), mount.ista
               (today's drawing.ista), and one file per widget (today's kit/)
  views/       shown.ista (the process's half), instance.ista (the view's half), wire.ista (their messages)
  pages/       page.ista
  inbox/       inbox.ista (ask, follow over people), reminders.ista
  tables/      tables.ista (today's data.ista)
```

`reactive/` and `components/` are today's computed, hooks core and kit, moved and kept working.
What a view author writes stays as it is: `button(label, respond:)`, `button(label, call:, callArg:)`
and `query(run, arg) -> Computed<Fetched<R>>`. Only their transport changes: a call or a query is a
message to the view's process (below), never a start the host runs. What leaves is the door's
plumbing (`Need`, `needs`, the host-fed `answer`), and the double standards the research lists in
the kit (which widgets take `Bind` or `State`, the `required` defaults, `table`'s own loop, the
unused `heading` and fold overload) are fixed in the same move.

### `views/wire.ista` (private to appkit)

```ista
enum Up:                                   # view → process
  Started(view: Int)
  Opened(view: Int)
  Did(view: Int, value: Json)              # a button's response
  Ask(view: Int, id: Int, run: String, arg: Json)   # a button's call or a query: `run` is the function's key
enum Down:                                 # process → view
  Props(props: Json)
  Answer(id: Int, result: Result<Json, String>)
```

### `views/instance.ista`: the view's half

One function, spawned by `shown.ista`, generic over the view:

```ista
ista async fn live<P, E>(parent: String, view: Int, person: PersonId, listing: Listing,
                         esc draws: sendable fn(P) -> Node<E>, esc props: P):
  send(parent, Started(view))      # delivered on the server, before the move
  runAt(person, listing)
  let mounted = mount(draws, props, [:])
  while true:
    const message = await receive()          # the first commit: from here on it runs in a browser
    let refused: String? = none
    match message:
      from "screen", Opened             → send(parent, Up.Opened(view)); every query is asked again
      from "screen", Event(node, value) → mounted.input(node, value):
                                            an edit            → the state it binds
                                            Act.Respond(value) → send(parent, Did(view, encoded))
                                            Act.Call(run, arg) → send(parent, Ask(view, id, run, arg))
                                            an error           → refused
      from parent, Props(props)         → remount on them, keeping the states (today's rule)
      from parent, Answer(id, result)   → a query's: its `Fetched` becomes Ready or Failed
                                          a call's: Err is `refused`; then every query is asked again,
                                          so what the call changed redraws
      anything else                     → refused = "Nothing here takes it"
    for each query the drawing reads and has no answer for: send(parent, Ask(view, id, run, arg))
    send("screen", Output{drawing: mounted.drawing(), refused})
```

`run` is `runtime.keyOf` of the function the button or query names, as today. A query is asked once
per argument value until the next `Opened` or call answer; its cache lives in the view's state.

### `views/shown.ista`: the process's half

- A context constant table of the views this instance shows: by number, the `Viewer` it is shown
  to, its address (once `Started` arrived), its latest props as JSON, the functions it may call
  (`serves`), a queue of what it did, and whether it was released.
- It registers one `intercept` (mailbox.ista) on first use, which handles appkit's `Up` messages
  inside the delivering call, with no waiter needed, so a view is served for as long as its context
  exists, whatever the code that showed it is doing, and after it returned:
  - `Started(view)` → record `message.from` as the address; if already released, `retire` it.
  - `Opened(view)` → `send(address, Props(latest))`.
  - `Did(view, value)` → queue `Acted{by: message.by, at: now(), value}`.
  - `Ask(view, id, run, arg)` → the function of the view's `serves` whose key is `run`, awaited with
    the view's `Viewer` and the decoded `arg`, its result sent as `Answer(id, Ok(encoded))`; a key
    the view doesn't serve, or an `arg` that doesn't decode, is `Answer(id, Err(why))`.
  - A message for an unknown view is dropped; anything else is not appkit's and queues for
    `receive()`.
- **`serves` is the whole of what a view can reach.** A view's person can make its process run
  exactly the functions the showing code listed for that view, as themselves (`Viewer` comes from
  the table, never from the message). What such a function permits, it checks itself (`holds`).
- API for app code (one way each; today's overloads and `post` go):

```ista
# A function a view may call or query, erased to its key and a JSON call.
fn serve<X: Decodable, R: Encodable>(run: ista async fn(Viewer, X) -> R) -> Served

ista fn show<P, E>(title: String, view: sendable fn(P) -> Node<E>, props: P, to: Viewer,
                   place: Place = Here, serves: Array<Served> = []) -> Shown<P, E>
ista fn update<P, E>(self: Shown<P, E>, props: P)          # keeps it as latest, sends it if open
ista async fn next<P, E>(self: Shown<P, E>) -> Acted<E>    # what its buttons respond with
ista fn keep<P, E>(shown: Shown<P, E>)                     # holds it for the context's life (today's display)
```

Releasing a `Shown` retires its view. `Acted<E>` is `{ by: PersonId, at: Time, value: E }`; `by` is
always the person the view was shown to, because the link accepts nothing else. A served function
that starts long work (a case that waits days) spawns it and returns, so its call answers.

### `pages/page.ista`

```ista
# Shows `view` to the viewer for the context's life, its props loaded again on every visit.
ista fn page<P, E>(viewer: Viewer, title: String, view: sendable fn(P) -> Node<E>,
                   load: ista async fn() -> P, serves: Array<Served> = [])
```

### `inbox/`

- `ask(to: Audience<R>, title, view, props, due, remind, serves) -> Acted<E>`: shows the view in
  `Todo` to each person of the audience (`Member(id)` through `viewerOf`, or `AnyOf(role)` through
  `membersOf`), awaits the first response, and releases them all. `follow(viewer, title, view,
  props, serves) -> Shown` shows in `Following`.
- `Audience<R>` is `Member(id) | AnyOf(role)`. `TurnsIn` goes (it needed a counter the host kept).
- A reminder is a timer in the asking code that calls `notify` for each person still asked.

### `tables/tables.ista`

Today's `data.ista` builders and `find`, `first`, `insert`, `update`. The `live` twins
(`lookup.ista`) go: a query runs in the view's process, which is ista code.

## 7. The app (`ista/leave/`), by feature

```
leave/
  app.ista
  roles.ista
  request/    request.ista (Request, Did, LeaveStatus), process.ista, form.ista, approval.ista,
              tracking.ista, fields.ista, home.ista (the Leave page)
  balances/   balances.ista (table, settings, changeLeft, leftOf, findBalances), team.ista (the
              Team page), daysLeft.ista, setLeft.ista, reset.ista, yearlyReset.ista
  panel.ista
```

```ista
const app = App:
  title: "Leave"
  summary: "Leave requests, the approver's decision, and days left"
  roles: roleInfo
  pages:
    leave: Page{title: "Leave", who: Roles([Role.Employees]), run: home}
    team: Page{title: "Team leave", who: Roles([Role.Hr]), run: team}
  services:
    requestLeave: Service{title: "Request leave", description: "…", who: Roles([Role.Employees]), run: requestLeave}
    daysLeft: Service{title: "Days left", description: "…", run: daysLeft}
    setLeft: Service{title: "Set days left", description: "…", who: Roles([Role.Hr]), run: setLeft}
  schedules:
    yearlyReset: Schedule{when: Yearly(month: Mar, day: 21), run: yearlyReset}
```

How today's shapes map:

- **A view is written as today.** `pageTeam`'s view keeps `query(findBalances, search)` and its
  rows' `button("Reset", call: reset, callArg: line.person)`; the Leave page keeps
  `button("Send", call: sendRequest, callArg: request)`. Search still runs as the person types.
- **A page** is a process that shows its view and lists what the view may call:

```ista
ista fn team(viewer: Viewer):
  page(viewer, "Team leave", teamView,
    load: ista async fn: TeamProps{yearlyDays: settings.yearlyDays},
    serves: [serve(findBalances), serve(reset)])

ista async fn findBalances(viewer: Viewer, search: String) -> Array<Balance>:
  if !holds(viewer.person.id, Role.Hr): return []
  …
```

- **`sendRequest` and `resetDaysLeft`** were `actions` slots only so a button could name them, and
  `findBalances` a `queries` slot. They leave `app.ista`: the page's `serves` lists them.
  `sendRequest` spawns the case (`process.run`) and returns.
- **`setLeft`** took its person and days as arguments; as a service it first shows a form asking
  for them, then its confirmation.
- **`process.run`**, `requestLeave`, `daysLeft`, `yearlyReset` keep their logic; only the calls
  into appkit change (`inbox.ask`, `inbox.follow`, `show`, `update`, `next`, `keep`, each view's
  `serves`). `daysLeft`'s card serves `requestLeave`, as its button calls it.
- The `live` duplicates (`daysLeft`/`leftOf`, `lookup`) go: `findBalances` and the pages' loads are
  ista code now.

## 8. The platform (`platform/`)

Mocks and the page; excluded from the "minimal TypeScript" goal but kept apart from wiring, as
today. It talks to ista only through `Host` and the server link.

- **Composition** (`server.ts`, `main.tsx`): build the externs, create the host and its link end,
  hand both to the platform. No world construction is copied between the two.
- **Externs** it binds: `holds`, `membersOf`, `viewerOf`, `notify`, `zone` (people directory and notices in
  memory), `findRows`, `insertRow`, `updateRow` (rows in memory), the app's `balances` and
  `settings`.
- **Listings** (`GET /me`): the app's pages and services whose `who` admits the person (`Everyone`,
  or a role the directory gives them: three lines of TypeScript, no ista run), and their notices.
  A person's views (To do, Following, the chat's, a page's) are not fetched: the browser's link
  already holds their records, and the page lists them by `listing.place` and `parent`.
- **Starting**:
  - `POST /pages/:page/open` → `host.has(name) || host.start(name, app.pages[page].run, [viewer])`
    with `name = page:<page>:<person>`; the pane shows the view whose `parent` is that name.
  - `POST /services/:service/start` → `host.start('service:' + uuid, app.services[service].run, [viewer])`;
    the chat shows the views whose `parent` is one of the person's service contexts and whose place is `Here`.
  - At install, per schedule: `host.has(name) || host.start('schedule:' + key, app.keep, [key, when])`,
    and `host.listen('schedules', …)` starts `app.schedules[due.schedule].run` in a new context with `[due.at]`.
- **Sessions**: a mock (`platform/sessions.ts`): the person a request names. It is the only place
  that decides who a browser is.
- **The page**: the picker, the lists, and the renderer. The renderer registers the endpoint
  `"screen"`, keeps the latest `Output` per view name, sends `Opened` when a pane mounts and on
  reconnect, and sends `Event` for an edit or a press: `DrawingView` and the node table stay as
  they are, minus `Closed`. A retired view's pane closes.

## 9. What a reader should be able to trace: one leave request

1. Sara opens the Leave page. Platform: `host.start('page:leave:sara', run=home, [viewer])`.
2. `home` calls `page(...)`, which `show`s the form: `spawn live(...)`. The spawned instance sends
   `Started`, calls `runAt('sara', {Leave, Here})`, mounts, and commits at its first `receive()`.
3. The server's host applies the outbox: `Started` is delivered to the page's context (its
   `intercept` records the address); the link stores the record and sends `moved` with the
   snapshot to Sara's browser.
4. Her browser's link adopts the snapshot into localStorage. The pane mounts and sends `Opened`;
   the view asks its process (`Up.Opened`), draws, and sends `Output` to `"screen"`. The process
   answers with fresh props; the view redraws.
5. She types: each edit is an `Event` delivered locally, a commit to localStorage, an `Output`. No
   frame leaves the browser. A reload restores the view with what she typed.
6. She presses Send: the view sends `Ask(view, id, sendRequest's key, request)` up. The server
   link checks the record, stamps `by: 'sara'`, delivers it. The page's context finds `sendRequest`
   in the view's `serves`, runs it as Sara (it spawns the request process) and answers.
7. The process `follow`s a tracking view to Sara and `ask`s the approvers: one view per approver,
   each moved to its person. Omid's browser gets `moved`; his To do lists it.
8. Omid approves: `Did(Decided(Approve, …))` goes up stamped `by: 'omid'`. `ask` returns, releases
   the approvers' views (`retire` each: off their lists), the process updates Sara's tracking view
   with the outcome.

## 10. How it is checked

- **Skeleton first.** One context that shows one view with a counter button, on two hosts joined by
  an in-memory channel: start, move, open, press, props back, retire, and a host restart on each
  side resuming from its store. The count of `host/` is reported then.
- **`host/` tests** (quick tier unless they build): routing (endpoint, local, link, undeliverable);
  one activation per instance at a time; a timer armed from `until` and re-armed after a restart; a
  watcher woken when what it watches ends; the outbox applied only after commit; `runAt` refused
  from a context; `retire` refused from anyone but the parent; every unbound extern refused.
- **Link tests**: a frame from a browser naming another person's view, or a `to` that is not the
  view's parent, is dropped; `by` is the session's person whatever the frame says; on connect a
  browser adopts what it lacks and drops what was retired; two browsers of one person both receive
  props; a snapshot of another build is dropped.
- **appkit `.test.ista`**: today's mount, edit, press and query tests moved; a call or query of a
  function the view's `serves` lacks is answered `Err` and runs nothing; a served function runs as
  the person the view was shown to; a call's answer asks the queries again; `occursAfter` tests moved to
  the contract; `Started` after release retires; `Opened` answered with the latest props after the
  showing call has ended.
- **The leave story** in process (`scenario/`), then over HTTP, then the page under happy-dom: the
  whole of §9, plus a reload in the middle of the form keeping what was typed, plus the yearly
  reset fired by a manual clock.
- `examples/build.slow.test.ts` keeps checking that the page bundles.

## 11. Removed on purpose, for the human to veto

- Stale-tab handling, versions and the JSON diff: a person's two browsers each run their own copy
  of a view; only props are shared.
- A service's arguments and the model-written call (`Action<A, Res>`, `description` stays as text).
- `TurnsIn` audiences. People who gain a role after an `ask` are not asked.
- The `Closed` node: a released view is retired and its pane closes.
- A view's title changing after it is shown (`update(title, props)`): the listing's title is fixed;
  what changes is drawn.
- The second app on a stub library (`stubapp`, `stubkit`) and its test.
- Server-side persistence of view state.

## 12. To verify before building on it

Each is believed true from the research; a failed one changes the design, so the skeleton checks
them first.

1. A spawned instance's snapshot, written into another store of the same build, activates there by
   name with a call (today's mirror does this with `activate` over `memoryStore`).
2. A context takes a call after the invocation that showed its views has ended, and its context
   constants still hold (needed for `Opened` after a service returned).
3. A struct field may default to a top-level function of the same package (`deliver`, `keep`), and
   the interface writes the default's start key into the constant's value.
4. A release handler on `Shown` (today's `Deferred`) may call an extern (`retire`).
5. `spawn` from inside a call's invocation names the child `<context>/<n>`, and the child's first
   segment runs inside the same activation.
6. A delivery is an invocation that may await (a served function's work) while other deliveries
   to the same context run, and the host needs nothing of its answer.
7. A view's instance, activated in the browser, reads no extern constant of the app (a view takes
   its data as props and answers). If it does, the browser's platform binds the same values.
