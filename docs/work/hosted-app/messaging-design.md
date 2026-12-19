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
  host/                 the execution host: executor, server, browser (§4, §5). No app, appkit or platform word.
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
  build/      build.ts (Build, read from a build's module and interface), on-disk.ts (Node)
  host.test-kit.ts
```

Each test file sits beside the code it tests and is named after it (`executor.slow.test.ts`,
`server.slow.test.ts`, `browser.slow.test.ts`, `local-storage.test.ts`); they run the test app
`ista/test-app/`, a page and a counter view written on the contract alone.

### The executor

```ts
export interface ExecutorOptions {
  readonly build: Build;
  readonly store: InstanceStore;            // istalang/store
  readonly clock: Clock;                    // istalang/clock
  readonly seed: Uint8Array;
  readonly externs: HostExterns;            // the platform's
  readonly forward: (message: Message) => void;   // for an instance this side doesn't run
  readonly movedViews?: MovedViews;         // the server's; a browser moves nothing
  readonly failed: (instance: string, reason: string) => void;
}

export interface Executor {
  readonly app: Readonly<Record<string, unknown>>;   // the build's `app`, functions as start keys
  readonly start: (name: string, key: string, args: readonly unknown[]) => Promise<void>;
  readonly send: (message: Message) => void;
  readonly listen: (name: string, listener: (message: Message) => void) => () => void;
  readonly has: (name: string) => boolean;
  readonly idle: () => Promise<void>;
}

interface Message { to: string; from: string; by?: string; body: unknown }   // JSON, integers bigint
interface MovedView { name: string; parent: string; person: string; listing: unknown }
interface MovedViews { add(view: MovedView): void; retire(name: string): void; has(name: string): boolean }
```

- **Instances run by activation** (`DeployedProgram.activate`), never a live `Runtime.open`: only an
  activation calls a start in a spawned instance by name, which is how a message reaches a view.
  A message is a call of the app's `deliver` start (`create: false`); `start` is a call with
  `create: true`. **One activation at a time**: a parent's activation runs what it spawns, so two
  never race over an instance.
- **Sending** goes to a listener of the name (the page's renderer is `"screen"`), else to an instance
  this side runs and didn't move, else `forward`.
- **Wakeups**: after each activation, the activated instance and those it spawned get their timer
  armed (`state.until`) and their awaited instances noted (`state.watching`); the awaiters of every
  instance that ended are activated. At creation the same is read for every instance in the store,
  so work persisted before a restart resumes. A timer of an instance a browser has since forgotten
  wakes nothing. Nothing about wakeups is stored.
- Host types are derived from `istalang/runtime`'s `Runtime` (`ReturnType<Runtime['deploy']>`), not
  exported again: no mirror, and no re-export the codebase's rules forbid. The only toolchain change
  is `istalang/directory-store`, a Node server's disk store.
- A build is one `ista build app.ista --const app --interface …`: its starts are the constant's
  functions and what they reach, which is all an executor starts.

### The host's externs

Each decides its rule at the call: a broken call throws, which fails its activation (nothing commits,
the failure is reported, the instance stays where it last committed), as an unbound extern does. An
allowed call's effect waits in the outbox, naming its instance, and runs once the activation's
commits are written; the effects of an instance whose committed state is `panicked` are dropped.

| Extern | Refused at the call when | Done after the commit |
|---|---|---|
| `send(to, body)` | never | `send({to, from: caller, body})` |
| `runAt(person, listing)` | no `MovedViews` (a browser); the caller is a context; it already ran at a person | `movedViews.add({name, parent, person, listing})` |
| `retire(view)` | no `MovedViews`; the caller isn't the view's parent | `movedViews.retire(view)` |

A panicking segment never happened (§14), and the host can't tell an instance's committed segments
of the activation from the panicking one, so it drops them all. Accepted: a panicked instance is
frozen for good (spec §12), so what it sent just before is from code already broken, and messages
are at most once across failures anyway. Known limit: a crash between an activation's commit and its
effects loses them; keeping them needs the runtime to commit the outbox.

### Size

About 515 lines designed; built 545 (non-test lines, neither blank nor comment): executor 118,
externs 79, wakeups 43, messages 20, server 58, people 65, browser 99, local-storage 26, build 37.
Against the bridge's 1,135.

## 5. Server and browser

`createServer({ ...ExecutorOptions without forward/movedViews, views: ViewStore, personOf })` gives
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
- `ViewStore` is `Pick<Map<string, StoredView>, 'get' | 'set' | 'values'>`: a `Map` in memory, or
  one the composition root persists. **A retired view stays, marked `retired`**: its snapshot stays
  in the executor's store, which can't forget an instance, so the mark is what keeps the server from
  ever running it.
- A message for a view no browser has open is dropped: the view asks again when opened.

`connectBrowser({ ...ExecutorOptions without store/externs/forward/movedViews, storage, person,
url, session?, fetch? })` gives `{ executor, views(), onViews(listener), close() }`:

- On a `views` event it writes the snapshot of every listed view its store lacks and forgets every
  stored view not listed (retired, maybe while it was away); a view it already runs keeps its own
  state. On a `message` event it sends the message to its executor.
- Messages for anything it doesn't run are posted one after another, so a view's reach its parent
  in order; a failed post is reported and the next is posted still. The event stream is opened again
  a second after it ends or is refused.
- It binds no platform extern: a view takes its data as props, and moves nothing.
- `fetch` is the global one in a page; tests give one calling the server's app in process.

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
always the person the view was shown to, because the server accepts nothing else. A served function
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
today. It talks to ista only through the server's and browser's executors (§5).

- **Composition** (`server.ts`, `main.tsx`): build the externs, create the server or the browser (§5),
  hand both to the platform. No world construction is copied between the two.
- **Externs** it binds: `holds`, `membersOf`, `viewerOf`, `notify`, `zone` (people directory and notices in
  memory), `findRows`, `insertRow`, `updateRow` (rows in memory), the app's `balances` and
  `settings`.
- **Listings** (`GET /me`): the app's pages and services whose `who` admits the person (`Everyone`,
  or a role the directory gives them: three lines of TypeScript, no ista run), and their notices.
  A person's views (To do, Following, the chat's, a page's) are not fetched: the browser (`views()`)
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

1. Sara opens the Leave page. Platform: `server.executor.start('page:leave:sara', home's key, [viewer])`.
2. `home` calls `page(...)`, which `show`s the form: `spawn live(...)`. The spawned instance sends
   `Started`, calls `runAt('sara', {Leave, Here})`, mounts, and commits at its first `receive()`.
3. The server's executor runs the outbox: `Started` is delivered to the page's context (its
   `intercept` records the address); the moved view is stored and Sara's browsers are sent their
   `views` again, the new one with its snapshot.
4. Her browser writes the snapshot into localStorage. The pane mounts and sends `Opened`;
   the view asks its process (`Up.Opened`), draws, and sends `Output` to `"screen"`. The process
   answers with fresh props; the view redraws.
5. She types: each edit is an `Event` delivered locally, a commit to localStorage, an `Output`. No
   request leaves the browser. A reload restores the view with what she typed.
6. She presses Send: the view sends `Ask(view, id, sendRequest's key, request)` up. The server
   checks it comes from Sara's live view to its parent, stamps `by: 'sara'`, delivers it. The page's context finds `sendRequest`
   in the view's `serves`, runs it as Sara (it spawns the request process) and answers.
7. The process `follow`s a tracking view to Sara and `ask`s the approvers: one view per approver,
   each moved to its person. Omid's browser gets its `views` again; his To do lists it.
8. Omid approves: `Did(Decided(Approve, …))` goes up stamped `by: 'omid'`. `ask` returns, releases
   the approvers' views (`retire` each: off their lists), the process updates Sara's tracking view
   with the outcome.

## 10. How it is checked

- **The host first** (P6), on `ista/test-app/`, a server and browsers calling its hono app in
  process:
  - `executor.slow.test.ts`: a view moved, opened, pressed, resumed after both sides restart and
    retired; later messages served while one awaits another instance; timers and awaited ends
    re-armed after a restart; one activation at a time; an undeliverable message reported; `runAt`
    refused from a context and the second time; `retire` refused from anyone but the parent; a
    panicked instance's effects dropped; the platform's externs bound on the server, refused in a
    browser, where a view reads none.
  - `server.slow.test.ts`: `by` stamped from the session; a message from another person's view, to
    anything but its parent, with no session, or that isn't one, refused; integers beyond 2^53 and
    long multi-byte text taken whole; every browser of a person told what its view is sent.
  - `browser.slow.test.ts`: a view keeps its own state across a reload; a view retired while the
    browser was away is forgotten on connecting. `local-storage.test.ts`: no snapshot of another
    build or person is read.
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
