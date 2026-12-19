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

## 0. Amendment: apps register themselves (human, 2026-12-19)

Supersedes every part below where the host or platform reads an `app` constant (§3 `app.ista`, §4
`Host.app`, §7's `const app`, §8's starting and schedules). The sections below are updated as built.

- **An app is one durable process.** Its entry module declares
  `ista async fn init(): appkit.run(App{title, summary, roles, pages, services, schedules})`. `App`,
  `Page`, `Service`, `Schedule`, `When` are appkit's; `appkit.run` holds every function by reference.
- **It registers through contract externs**, data only, with no app argument: `setAppMetadata(title,
  summary)`, `addRole(role, title)`, `addPage(name, title, roles)`, `addService(name, title,
  description, roles)`. The platform files each under the calling instance's app (the first segment of
  `HostCall.instance`) and filters its listings by them; services of all apps are listed together.
- **Several apps are installed at once**, each its own build and its own `init` context named after
  the app (`leave`). Its pages and services are children of that context (`leave/7`). The host keeps
  one deployed program per app and finds each build's `init` and the contract's `deliver` by name.
- **Starting is a message to the app**: the platform sends `Open{page, viewer}` / `Start{service,
  viewer}` to the app's context, and appkit spawns the function it holds (one page process per page and
  person). The platform starts `init` once at install, which registers the app. No ista or TS code
  runs a page, service or schedule by key.
- **Schedules** are `appkit.run`'s loop: the soonest run among the declared schedules, `await
  time.at(next)`, `spawn` that schedule's function, repeat.
- **Roles are per app**: the directory gives a person `(app, role)` pairs; `holds(person, role)` checks
  the caller's app.
- **The build is a plain whole build**: no `--const`, no interface file. A view's record carries its
  app, so the browser loads the build that restores it.
- **Costs accepted**: an `init` keeps the code it started with, so stores are wiped on a new build;
  the host gains about 15 lines for several programs.
- **Persistence across a backend restart is out of scope**: the backend keeps its instances and
  views in memory (`memoryStore`). Only a browser's views persist, in `localStorage`, across a reload.

## 1. The model in one page

- **One host.** `host/` runs compiled ista instances over a store. The server and the browser run
  the same executor; they differ only in the store (disk, localStorage), the HTTP end, and the
  externs the platform binds.
- **A process** (a service, a page, a schedule's run) is an ista context on the server.
- **A view** is an instance its process *spawns* with the language's own `spawn`, which then *moves*:
  its first segment runs on the server, it asks the host to run it at a person (`runAt`), and from
  its first commit on it only ever runs in that person's browsers. What moves is its snapshot, the
  same text the runtime persists to resume it. Nothing else of a view crosses: no door, no
  document, no diff, no version.
- **Messages are the only link.** An instance sends `send(to, body)`; the host delivers it to the
  instance named `to`: locally, or over HTTP when that instance runs on the other side. A view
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
 │ executor: contexts           │  HTTP: /messages  │ executor: view instances     │
 │  service / page / schedule ──┼─ views, message ──┼─▶ view  ⇄ "screen"           │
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
    views-test-app/     appkit's views' tests' app, the second app installed in the apps test
    test-app/           the host's tests' app, with no appkit
  host/                 the execution host: executor, server, browser (§4, §5). No app, appkit or platform word.
  platform/             mocks and the page (§8): people, sessions, tables, listings, React
  scenario/             the leave story and several apps installed, run in process and over HTTP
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

### `app.ista`: what an app tells the platform, and what it is told

```ista
extern fn setAppMetadata(title: String, summary: String)
extern fn addRole<R: Encodable>(role: R, title: String)
# `roles`: whom it is listed to, everyone when none.
extern fn addPage<R: Encodable>(name: String, title: String, roles: Array<R>?)
extern fn addService<R: Encodable>(name: String, title: String, description: String, roles: Array<R>?)

enum ToApp { Open(page: String, viewer: Viewer), Start(service: String, viewer: Viewer), Boot }

extern zone: Zone   # the installation's time zone, which appkit's schedules read
```

Data only: no app argument, the platform filing each call under the calling app (its externs are
bound per app). Roles only filter what is listed; a process that must refuse a person checks `holds`
(people.ista) itself. `App`, `Page`, `Service`, `Schedule` and `When` are appkit's (§6).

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
enum Place { Here, Page(name: String), Todo(due: Time? = none), Following }

shared struct _Box { queue: Inbox<Message>, taken: (ista async fn(Message) -> Bool)? = none }
ista const _box = new _Box{queue: Inbox.create<Message>()}

# The one start the host calls to deliver a message, each delivery an invocation of
# its own. A library may take messages before they queue (`intercept`): one that returns true is
# handled in that invocation, which may await, with no waiter. The host ignores the call's answer.
ista async fn deliver(message: Message): …
ista fn intercept(taken: ista async fn(Message) -> Bool): …
ista fn receive() -> Future<Message, Ista>: _box->queue.receive()
```

`Place.Here` is where the process was started: the chat of a service, the pane of a page, which
appkit's `process` names as `Page(name)`.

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

`Opened` is sent when a pane mounts a view and again whenever the browser reconnects; a view answers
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

### `tables.ista`

Today's `store.ista`, cut to what is used: `Table<R>`, `Row<R>`, `RowId`, `Query<R>` with `Cond {
field, value }` (equality only), `Patch<R>`, `Change`, and the externs `findRows`, `insertRow`,
`updateRow`. `Linked` and `Op` go.

### The extern list, closed

| Extern | Bound by | In the browser |
|---|---|---|
| `send` | host | bound |
| `runAt`, `retire` | host | refused |
| `setAppMetadata`, `addRole`, `addPage`, `addService` | platform, per app | refused |
| `holds`, `membersOf`, `viewerOf`, `notify`, `zone` | platform, per app | refused |
| `findRows`, `insertRow`, `updateRow` | platform | refused |
| an app's own extern constants (`balances`, `settings`) | platform | refused (a view takes its data as props; host/probe.slow.test.ts shows a view that reads none runs) |

"Refused" means bound to a function that throws naming the extern's key; the host does this for
every key the build declares that it was given no function for, in one place (`host/externs.ts`). A
host extern that throws fails the activation calling it: nothing of it commits, the failure is
reported, and the instance stays where it last committed. `runAt` and `retire` are refused on a host
with no `Moving` (a browser's).

## 4. The host (`host/`)

```
host/
  executor/   runs an app build's instances, the same on both sides
    executor.ts   createExecutor: activations one at a time, routing a message, listeners
    externs.ts    the host's externs (send, runAt, retire): rules at the call, effects after the commit
    wakeups.ts    timers and awaited ends, read from committed states
    messages.ts   Message, MovedView, MovedViews, ViewSnapshot: what crosses sides
  server/     the server: an executor, the views moved to people, the HTTP endpoint (hono)
    server.ts     createServer: GET /messages streams events down, POST /messages takes one up
    people.ts     each person's moved views and connected browsers
  browser/    a person's browser: an executor over localStorage, talking to /messages with fetch
    browser.ts    connectBrowser
    local-storage.ts  the store, prefixed by build and person
  build/      build.ts (Build, and the key `init` is started by), on-disk.ts (Node)
  host.test-kit.ts
```

Each test file sits beside the code it tests and is named after it (`executor.slow.test.ts`,
`server.slow.test.ts`, `browser.slow.test.ts`, `local-storage.test.ts`); they run the test app
`ista/test-app/`, a page and a counter view written on the contract alone.

### The executor

```ts
export interface ExecutorOptions {
  readonly builds: ReadonlyMap<string, Build>;   // each installed app's, by the app's name
  readonly store: RemovableStore;           // istalang/store
  readonly clock: Clock;                    // istalang/clock
  readonly seed: Uint8Array;
  readonly externs: (app: string) => HostExterns;   // the platform's, bound per app
  readonly forward: (message: Message) => void;   // for an instance this side doesn't run
  readonly movedViews?: MovedViews;         // the server's; a browser moves nothing
  readonly failed: (instance: string, reason: string) => void;
}

export interface Executor {
  readonly start: (app: string, name: string, key: string, args: readonly unknown[]) => Promise<void>;
  readonly send: (message: Message) => void;
  readonly listen: (name: string, listener: (message: Message) => void) => () => void;
  readonly has: (name: string) => boolean;
  readonly adopt: (name: string, snapshot: string) => void;   // takes an instance in, armed
  readonly forget: (name: string) => void;                    // lets it go, disarmed
  readonly idle: () => Promise<void>;                         // nothing runs or waits to
  readonly busy: () => boolean;
  readonly idle: () => Promise<void>;
}

interface Message { to: string; from: string; by?: string; body: unknown }   // JSON, integers bigint
interface MovedView { name: string; app: string; parent: string; person: string; listing: unknown }
interface MovedViews { add(view: MovedView): void; retire(name: string): void; has(name: string): boolean }
```

- **Instances run by activation** (`DeployedProgram.activate`), never a live `Runtime.open`: only an
  activation calls a start in a spawned instance by name, which is how a message reaches a view.
  A message is a call of the contract's `deliver` start (`create: false`) into the program the
  instance runs, which the runtime knows (`programOf`); `start` is a call with `create: true` into the
  named app's program. Every installed app's build is deployed on one runtime over one store. **One activation at a time**: a parent's activation runs what it spawns, so two
  never race over an instance.
- **Sending** goes to a listener of the name (the page's renderer is `"screen"`), else to an instance
  this side runs and didn't move, else `forward`.
- **Wakeups**: after each activation, the activated instance and those it spawned get their timer
  armed (`state.until`) and their awaited instances noted (`state.watching`); the awaiters of every
  instance that ended are activated. The same is read for every instance in the store at creation
  (a browser's views across a reload) and for each instance adopted; one forgotten is disarmed.
  Nothing about wakeups is stored.
- **What an executor holds changes only through it**: `adopt` and `forget` write the store and arm
  or disarm its wakeups together.
- Host types are derived from `istalang/runtime`'s `Runtime` (`ReturnType<Runtime['deploy']>`), not
  exported again: no mirror, and no re-export the codebase's rules forbid. The only toolchain change
  is `RemovableStore` (`istalang/store`): a store a host drops an instance's snapshot from.
- A build is one plain `ista build app.ista` (`host/build/`): every start of the program, with no
  `main` (a host starts by key, §17.3). The platform starts an app's `/pkg/app.init()` once.

### The host's externs

Each decides its rule at the call: a broken call throws, which fails its activation (nothing commits,
the failure is reported, the instance stays where it last committed), as an unbound extern does. An
allowed call's effect waits in the outbox, naming its instance, and runs once the activation's
commits are written; the effects of an instance whose committed state is `panicked` are dropped.

| Extern | Refused at the call when | Done after the commit |
|---|---|---|
| `send(to, body)` | never | `send({to, from: caller, body})` |
| `runAt(person, listing)` | no `MovedViews` (a browser); the caller is a context; it already ran at a person | `movedViews.add({name, app, parent, person, listing})` |
| `retire(view)` | no `MovedViews`; the caller isn't the view's parent | `movedViews.retire(view)` |

A panicking segment never happened (§14), and the host can't tell an instance's committed segments
of the activation from the panicking one, so it drops them all. Accepted: a panicked instance is
frozen for good (spec §12), so what it sent just before is from code already broken, and messages
are at most once across failures anyway. Known limit: a crash between an activation's commit and its
effects loses them; keeping them needs the runtime to commit the outbox.

### Size

About 515 lines designed; built 545 for one app, 559 for several (§0 allowed ~15), non-test lines
neither blank nor comment. Against the bridge's 1,135.

## 5. Server and browser

`createServer({ ...ExecutorOptions without forward/movedViews, personOf })` gives
`{ executor, app, viewsOf(person) }`, `app` a hono app the platform mounts or serves:

- `GET /messages` streams server-sent events to a browser of the session's person: `views`, all of
  their live views, each with the snapshot the executor's store holds of it, on connecting and on
  every move or retirement (one event the browser reconciles, not one per change); and `message`, a
  message for one of their views.
- `POST /messages` takes one message up. **Identity is the only check**, at the one boundary a
  browser crosses: the body is parsed (canonical JSON, then zod) or answered 400; it is taken only
  from a live view of the session's person, only to that view's parent (else 403, reported), and
  stamped `by` the session's person, whatever it said. No session: 401. `personOf(request)` is the
  platform's session; the host never reads a person from a body.
- Moved views are kept in memory. **A retired view is let go of**: off its person's list, and
  forgotten by the executor (`forget`).
- A message for a view no browser has open is dropped: the view asks again when opened.

`connectBrowser({ ...ExecutorOptions without store/externs/forward/movedViews, storage, person,
url, session?, fetch? })` gives `{ executor, views(), onViews(listener), close() }`:

- On a `views` event its executor adopts every listed view it lacks and forgets every stored view
  not listed (retired, maybe while it was away); a view it already runs keeps its own state. On a `message` event it sends the message to its executor.
- Messages for anything it doesn't run are posted one after another, so a view's reach its parent
  in order; a failed post is reported and the next is posted still. The event stream is opened again
  a second after it ends or is refused.
- It binds no platform extern: a view takes its data as props, and moves nothing.
- `fetch` is the global one in a page; tests give one calling the server's app in process.
- Closing a browser hangs up its event stream, so the server lets go of the connection.
- **Tests wait until nothing is left to run**, never a count of rounds: each executor's `idle` and
  `busy`, and what crosses between the sides, watched by the test kit around the fetch it injects
  (`host/wire.test-kit.ts`: requests unanswered, event bytes written and not yet read).

## 6. appkit (`ista/appkit/`), by feature

```
appkit/
  app/         app.ista (App, Page, Service, Who, and `run`: the app's process)
  schedules/   schedules.ista (Schedule, When, At, Month, Weekday, occursAfter, dueAfter)
  reactive/    computed.ista (the graph), state.ista (a mount's scope: state, bind, computed,
               Reactive, valueOf, query and Fetched)
  components/  component.ista (Component, Node<E>, Act, Canvas, Children), mount.ista (Mounted),
               button.ista, inputs.ista, containers.ista, content.ista
  views/       show.ista (the process's half), view-instance.ista (the view's), wire.ista (their messages)
  pages/       page.ista
  inbox/       inbox.ista (ask, follow, Audience, Remind)
  tables/      tables.ista
```

What a view author writes is today's: `button(label, respond:)`, `button(label, call:, callArg:)`,
`query(run, arg) -> Computed<Fetched<R>>`; only their transport is new: a call or a query is a message
to the view's process, never a start the host runs. Every input takes a `Bind` and is optional unless
`required`; widgets are grouped by kind (inputs, containers, content), each family one private struct
drawn one way. States and queries are made in setup only.

### `app/app.ista`: the app's process

```ista
struct App<R, Pages: { [_]: Page<R> }, Services: { [_]: Service<R> }, Schedules: { [_]: Schedule }> {
  title, summary, roles: Map<R, String>, pages: Pages, services: Services, schedules: Schedules }
struct Page<R> { title, who: Who<R> = Everyone, run: sendable ista async fn(Viewer) }
struct Service<R> { title, description, who: Who<R> = Everyone, run: sendable ista async fn(Viewer) }
ista async fn run<R: Encodable>(app: App<R>)
```

Pages, services and schedules are structs, a field per one, named by the field and read with field
loops (`for name, page in ...app.pages`, §11.2); roles are a map, each keyed by the role's value.
`run` registers the app (`setAppMetadata`, `addRole`, `addPage`, `addService`), then loops for good: a
`select` between its next message and the soonest schedule (`dueAfter`). `Open` spawns the person's
page process once per page and person (`opened`, a set of page and person), `Start` a service's
process, and a schedule falling due is spawned with its time. Only the platform, on the server, speaks to it (a
message stamped `by` is ignored). Every function is held by reference; nothing runs by key.

A page's or service's process is `show.ista`'s `process(run, viewer, here)`: it runs `run`, its `Here`
being `here` (`Place.Page(name)` for a page, the chat for a service), then lives as long as a view it
showed does (a spawned instance that ended takes no more messages).

### `views/wire.ista` (private to appkit)

```ista
enum Up:                                   # view → process
  Started(view: Int)
  Opened
  Did(value: Json)                         # a button's response
  Ask(key: String, run: String, arg: Json) # a query: `key` its function's key and argument
  Call(run: String, arg: Json)             # a button's call
enum Down:                                 # process → view
  Props(props: Json)
  Answered(key: String, result: Result<Json, String>)
  Called(result: Result<Json, String>)
```

The process knows a view by the name its messages come from, once its `Started` named its number.
A view sends `Started` in its first segment, on the server, before it moves, so the process takes
one only from its own side (no `by`) and only for a number not yet named: a view speaks only for
itself, whatever its browser sends. A function is named on the wire by `wireKey(f)`.

### `views/view-instance.ista`: the view's half

`viewInstance(parent, view, person, listing, draws, props)`, spawned by `show`: sends `Started`,
calls `runAt`, mounts, and from its first commit runs in the browser, one message at a time:

- from the parent: `Props` remounts on new props (`remount`), keeping the states and the queries'
  last answers, every query asked again (the same props change nothing);
  `Answered` gives a query its answer; `Called` refuses with its error, then asks every query again.
- from the screen: `Opened` asks every query again and tells the parent; `Event` is an edit, a
  response (`Did`) or a call (`Call`), or refused.
- then it asks each query the drawing reads and nobody asked since (`Scope.toAsk`, which marks them:
  what was asked lives in the scope, so a remount asks again), and sends the screen its `Output`,
  whose `refused` stays until the person's next input.

### `views/show.ista`: the process's half

A context constant table of the views this instance shows, each a shared `_View`: the `Viewer` it is
shown to, its props as JSON, its `serves`, the inbox its responses queue in, its `reload`, its name
once started, and whether it is released or kept. One `intercept` takes appkit's `Up` messages inside
the delivering invocation, so a view is served for as long as its context lives:

- `Started` records the name, or retires a view already released; `Opened` loads its props again
  (`reload`) and sends them; `Did` queues `Acted{by: the viewer, at: now, value}`; `Ask`/`Call` run
  the function of its `serves` whose key is `run`, as its viewer, and answer (`Err` when not listed).

```ista
# A function views may call or query, as their process runs it: by its key, on JSON.
fn serve<X, R>(esc run: inert ista async fn(Viewer, X) -> R) -> Served
ista fn show<P, E = Never>(title, view, props, to: Viewer, place = Here, serves = [], load = none) -> Shown<P, E>
# One instance per person; `next` gives the first response of any of them.
ista fn showToEach<P, E = Never>(title, view, props, people: Array<Viewer>, place, serves, load) -> Shown<P, E>
ista fn update<P, E>(self: Shown<P, E>, props: P)          # kept, and sent to the open views
ista async fn next<P, E: Decodable>(self: Shown<P, E>) -> Acted<E>
ista fn keep<P, E>(shown: Shown<P, E>)                     # shown for the context's life
```

Releasing a `Shown` retires its views unless kept. Stored closures are `inert` (§6.4): the views'
table reaches a disposable (their inboxes), so only inert functions may be kept in it (§16).

### `pages/page.ista`

```ista
# Shows `view` to the viewer for the context's life, its props loaded again on every visit.
ista async fn page<P, E = Never>(viewer, title, view, load: inert ista async fn() -> P, serves = [])
```

### `inbox/inbox.ista`

- `ask(to: Audience<R>, title, view, props, due, remind, serves) -> Acted<E>`: `showToEach` in `Todo`
  over `viewerOf(id)` or `membersOf(role)`, the first response taken, every view then released.
- `Remind{after, every}`: while asked, a `select` between the response and the next reminder time, at
  which everyone still asked gets a notice (`notify`).
- `follow(viewer, title, view, props, serves) -> Shown` shows in `Following`.

### `tables/tables.ista`

Today's `data.ista` builders (`query`, `eq`, `patch`, `set`) and `find`, `first`, `insert`, `update`;
`lookup.ista`'s live twins are gone: queries run in the view's process, which is ista code.

## 7. The app (`ista/leave/`), by feature

```
leave/
  app.ista  roles.ista  settings.ista  panel.ista
  request/    request.ista (Request, Did, LeaveStatus), fields.ista, views.ista (approval, tracking),
              process.ista (sendRequest, run), home.ista (the Leave page)
  balances/   balances.ista (the table, leftOf, changeLeft, findBalances, reset, yearlyReset),
              team.ista (the Team page), days-left.ista, set-left.ista
```

```ista
ista async fn init():
  const app = App:
    title: "Leave"
    summary: "Leave requests, the approver's decision, and days left"
    roles: [Role.Employees: "Employees", Role.Approvers: "Approvers", Role.Hr: "HR"]
    pages: struct{leave: Page{title: "Leave", who: Roles([Role.Employees]), run: home}, team: …}
    services: struct{requestLeave: Service{…, run: home}, daysLeft: …, setLeft: …}
    schedules: struct{yearlyReset: Schedule{when: Yearly(month: Mar, day: 21), run: yearlyReset}}
  await run(app)
```

How the old shapes map:

- **Request leave** is the Leave page's process run as a service, its view in the chat: one way to
  send a request.
- **A view is written as before.** The Team page's view keeps `query(findBalances, search)` and its
  rows' `button("Reset", call: reset, callArg: line.person)`; the Leave page's `button("Send", call:
  sendRequest, callArg: request)`. Search runs as HR types.
- **A page** is a process that shows its view and lists what the view may call:
  `await page(viewer, "Team leave", teamView, load, serves: [serve(findBalances), serve(reset)])`.
  `findBalances` and `reset` check `holds(viewer, Role.Hr)` themselves.
- **`sendRequest`, `resetDaysLeft`, `findBalances`** were slots only so a view could name them; the
  page's `serves` lists them now. `sendRequest` spawns the request's process and returns.
- **The request's process** follows a tracking view and asks the approvers; once decided, the tracking
  view shows the outcome with a Dismiss button, and the process ends when the requester dismisses it,
  so its views live exactly as long as it does (a spawned instance that ended takes no more messages).
- **`setLeft`** is one view: whose and how many, then Set; it shows what was set.
- **Days left** shows the days in the chat; its old "Request leave" call is gone (the service list
  offers it).

## 8. The platform (`platform/`)

Mocks and the page; excluded from the "minimal TypeScript" goal but kept apart from wiring, as
today. It talks to ista only through the server's and browser's executors (§5).

- **Composition**: `platform/backend.ts` (the host's server over every installed app's build, the
  installation's externs per app, the platform's routes beside `/messages`, the apps installed),
  mounted by `server.ts`; `main.tsx` bundles the builds and connects the picked person
  (`platform/web/connect.ts`, a client of the routes' own types, `hono/client`).
  `installation.ts`'s `INSTALLED` names the installed apps, each as its folder under `ista/`, which
  `prepare.ts` builds into `build/<app>/`, the backend loads and the page bundles.
- **Installation** (`platform/installation/`): people and each app's roles they hold, the session
  header (`x-person`, the one place deciding who a browser is), notices, each app's data (leave's
  settings and table), the zone, and the table store, as externs bound per app.
- **Registry** (`platform/slots/registry.ts`): what each app registered, filed under the app whose
  externs were called, in memory.
- **Slots** (`platform/slots/slots.ts`): `GET /me` lists every app's pages and services the person's
  roles admit, and their notices; `POST /pages/:app/:page` and `POST /services/:app/:service` send the
  app's process `Open` and `Start`; installing starts each app's `init`, in a context named after the
  app.
- **The page** (`platform/web/`): the picker, the nav, and a pane per view, placed by its listing
  (`web/places.ts`): a page's views (`Place.Page` of that app), the chat (`Here`), To do,
  Following. `screen.ts` is the `"screen"` endpoint: each view's latest `Output`, and
  `Opened`/`Event` sent to a view. The renderer (`platform/components/`) is the screen format as
  React, integers as `bigint`.

## 9. What a reader should be able to trace: one leave request

1. Sara opens the Leave page: the platform sends `leave` (the app's process) `Open{leave, Sara}`,
   which spawns her page process `leave/N` running `home` by reference.
2. `home` calls `page(...)`, which `show`s the form: `spawn viewInstance(...)`. The view sends
   `Started`, calls `runAt('sara', {Leave, Page("leave")})`, mounts, and commits at its first `receive()`.
3. The server's executor runs the outbox: `Started` is delivered to the page process (its
   `intercept` records the name); the moved view is stored and Sara's browsers are sent their
   `views` again, the new one with its snapshot.
4. Her browser writes the snapshot into localStorage. The pane mounts and sends `Opened`;
   the view asks its process (`Up.Opened`), draws, and sends `Output` to `"screen"`. The process
   answers with fresh props; the view redraws.
5. She types: each edit is an `Event` delivered locally, a commit to localStorage, an `Output`. No
   request leaves the browser. A reload restores the view with what she typed.
6. She presses Send: the view sends `Call(sendRequest's key, request)` up. The server
   checks it comes from Sara's live view to its parent, stamps `by: 'sara'`, delivers it. The page's context finds `sendRequest`
   in the view's `serves`, runs it as Sara (it spawns the request process) and answers.
7. The process `follow`s a tracking view to Sara and `ask`s the approvers: one view per approver,
   each moved to its person. Ali's browser gets its `views` again; his To do lists it.
8. Ali approves: `Did(Decided(Approve, …))` goes up stamped `by: 'ali'`. `ask` returns, releases
   the approvers' views (`retire` each: off their lists), the process updates Sara's tracking view
   with the outcome.

## 10. How it is checked

- **The host first** (P6), on `ista/test-app/`, a server and browsers calling its hono app in
  process:
  - `executor.slow.test.ts`: a view moved, opened, pressed, resumed after a reload and retired; later
    messages served while one awaits another instance; one activation at a time; an undeliverable message reported; `runAt`
    refused from a context and the second time; `retire` refused from anyone but the parent; a
    panicked instance's effects dropped; the platform's externs bound on the server, refused in a
    browser, where a view reads none.
  - `server.slow.test.ts`: `by` stamped from the session; a message from another person's view, to
    anything but its parent, with no session, or that isn't one, refused; integers beyond 2^53 and
    long multi-byte text taken whole; every browser of a person told what its view is sent.
  - `browser.slow.test.ts`: a view keeps its own state across a reload; a view retired while the
    browser was away is forgotten on connecting; a view taken in while it awaits a timer wakes.
    `local-storage.test.ts`: no snapshot of another
    build or person is read.
- **appkit**: `components/mount.test.ista` (mount, edit, press, queries, asking once, a remount
  keeping states and answers) and `schedules/schedules.test.ista` (`occursAfter`), in ista;
  `views/show.slow.test.ts` on the host over `ista/views-test-app`: a served query runs as the viewer,
  a call re-asks the queries, an unserved call or query runs nothing and is refused, new props re-ask
  the queries, a reopened view gets the latest props, a view let go of before it started is retired.
- **The leave story** (`scenario/leave.slow.test.ts`) in process and over HTTP, and the page under
  happy-dom (`platform/web/app.slow.test.tsx`): the whole of §9, plus a reload in the middle of the
  form keeping what was typed, and the yearly reset fired by a manual clock. `leave.identity.slow.test.ts`:
  a view claiming another's number takes nothing over; an unserved call is refused on the view; the
  Leave page shows nothing to a person who isn't an employee, whatever is posted.
- **Several apps** (`scenario/apps.slow.test.ts`): leave and the probe app list their services together,
  and each page or service started runs in its own app.
- `examples/build.slow.test.ts` keeps checking that the page bundles.

## 11. Removed on purpose, for the human to veto

- Stale-tab handling, versions and the JSON diff: a person's two browsers each run their own copy
  of a view; only props are shared.
- A service's arguments and the model-written call (`Action<A, Res>`, `description` stays as text).
- `TurnsIn` audiences. People who gain a role after an `ask` are not asked.
- The `Closed` node: a released view is retired and its pane closes.
- The Days left card's "Request leave" call (the services list offers it), and Set days left's
  separate confirmation (one view asks whose and how many, then sets).
- A view's title changing after it is shown (`update(title, props)`): the listing's title is fixed;
  what changes is drawn.
- The second app on a stub library (`stubapp`, `stubkit`) and its test.
- Server-side persistence of view state, and any persistence across a backend restart (the backend
  runs on `memoryStore`; `Boot` and a persisted view store went with it).

## 12. To verify before building on it

Each is believed true from the research; a failed one changes the design, so P6 checks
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
