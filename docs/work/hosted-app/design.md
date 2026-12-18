---
description: final shape of the examples package and the hosted-app example — one npm package hosting isolated examples, hosted-app's app contract, snapshot-sync bridge and platform mocks; read before building or examining any hosted-app phase
owner: tech-lead
status: active
applies_to: examples/
last_verified: 2026-12-18
last_updated: 2026-12-18
tags: [example, examples-package, hosted-apps, host, wire, react, server]
---

# hosted-app — design

Research behind it: `research/single-examples-package.md`.

## 1. One examples package

`examples/` is the root's one workspace package (`examples/package.json`), hosting every example,
FormBuilder and hosted-app now, more later. **One start shows them all:** `npm run dev` in `examples/`
(or `npm run examples` at the root) opens a landing page listing the examples; picking one opens it.
Examples share **hosting only**; each keeps its own Istalang packages, runtime glue, renderer, styling
and design.

```
examples/
  package.json        every example's deps; `dev`, `build`, `start` (`vite preview`), `<folder>:<script>`
  tsconfig.json       one TS config for every example, extending the root's
  examples.ts         what the package holds: its examples, their pages and preparations (Node only)
  prepare.ts          runs every `<folder>:prepare` before `dev` and `build`
  vite.config.ts      one Vite config: multi-page over every example, the browser shims, backends mounted
  index.html          the landing page: plain HTML, the pages' links written in by vite.config.ts
  README.md           how examples are hosted, and how to add one
  FormBuilder/        as today, minus package.json/tsconfig.json/vite.config.ts; served at /FormBuilder/
  hosted-app/         served at /hosted-app/, its backend at /hosted-app/api/
```

- **What makes a folder an example:** being a top-level folder (hidden ones, `node_modules` and
  `dist` aside). An `index.html` at its top is its page, served at `/<folder>/`. Optional, by
  convention: `server.ts` exporting `startBackend(): Connect.NextHandleFunction` (Vite's own type, so
  the example imports nothing of the hosting), which the hosting mounts at `/<folder>/api/` in Vite's
  dev server and in `vite preview` (`start`) alike; a
  `<folder>:prepare` script (FormBuilder's form builds, hosted-app's `ista build`), which `dev` and
  `build` run first. The landing page, Vite's inputs and the mounts are all derived from the folders:
  no list of examples is kept anywhere. An example's title is its `index.html`'s `<title>`.
- **Isolation in one server:** each example is its own document (a page load apart, never a route in
  a shared app), so no CSS, `:root` variable, dark class or global state crosses. Its CSS scans only
  its folder (`@import "tailwindcss" source("./")`). An import from one example's folder into
  another's fails lint; an example imports only npm packages (istalang through its exports) and
  itself. The hosting files import no example except through the conventions above.
- **Shared:** npm deps (one version each, the React/Vite/Tailwind stack FormBuilder uses), the TS
  config, the Vite config and its browser shims, the root's test/lint/typecheck/cohesion/knip wiring.
  Hosting files are files at `examples/`'s top, never a folder: every top-level folder is an example
  (`test/examples.slow.test.ts`, which skips `node_modules`).
- `/pkg/` is still the nearest `package.ista`, so module keys (`/pkg/form-builder/…`) and golden data
  don't move. Tests and scripts that hard-code FormBuilder's path or run its npm scripts from its folder
  follow the namespaced scripts.
- Typecheck, cohesion and lint cover `examples/` (today cohesion sees no example file and the
  generator is typechecked by nothing).

## 2. hosted-app

A host running small Istalang apps, played for one app (`leave`) over its app library (`appkit`): a
Node backend that runs the workflows and a React page people use. The browser's copy of a view holds
only the view, its props and its states; the server holds the cases and every copy and is the
authority on synced states, queries, presses and who may see what.

```
examples/hosted-app/
  appkit/               the app library, ista; its TS side beside it:
    renderer/           the kit's node union, applyPatch, textOf, one React view per node type
  leave/                the app, ista
  host/
    wire.ts             the wire contract (§3): types only
    world.ts            deploying a build over a store, clock and id source passed in; extern keys
    server/             the core: copies, door, externs, people, duties
    http/               both ends of HTTP, client and server in files apart (the page imports the client)
    client/             a tab: resume a copy, feed it, pending edits, over a Transport
    web/                the page: person picker, pages, Inbox, notices, a view in a tab
  scenario/             the scripted run, a counting Transport, run script, slow tests
  index.html            its page;  server.ts  its backend (host/http's server handler, the core on a wall clock)
```

File splits inside a folder are the implementer's; `wire.ts`, `Transport` and the folder owners are
binding.

### What stays ista

Host duties whose rules are the app library's are ista functions in `appkit`, which the host starts
(`live.start`, as it starts a page's `load`). No TS re-implements them:

- whether a `Who` admits a person with given roles (today `door.mjs`'s `admits`);
- whether a placed view's `Place`/`Audience` reaches a person (`Member`, `AnyOf`; `TurnsIn` is assigned
  when placed, the role's members in directory order taking turns, and then reaches as `Member`): the core keeps each role's turn counter and passes it in, so the ista
  function picks the member;
- the next occurrence of a schedule's `When` after a time, in the installation's zone;
- the next reminder time of a `Remind` for a view placed at a time.

### Server core (`host/server/`)

- `createServer({ world, build, people, clock })`: the Transport (below) plus `activate` and the
  inspection the scenario reads (store, placed, copies, rows). Transport-free: no HTTP, no compression,
  no counting.
- **People directory** (`server/people`): the installation's people, each a `Person` and the app roles
  it binds them to (Sara, Ali, Hana). The core resolves a `PersonId` to a viewer and roles; nothing
  else holds them. The page's picker and the scenario read the same directory.
- **Duties on the clock:** the core asks the clock (`Clock.until`) for the earliest due duty: a
  reminder (it records a notice for the reached people) or a schedule occurrence (it starts the
  schedule's run in a new context). Times come from the ista functions above.
- Ids (contexts, calls) come from a counter, never the clock.

### Transport (`host/wire.ts`)

```ts
interface Transport {
  post(person: PersonId, view: ViewKey, body: PostBody): Promise<Reply>;
  listen(person: PersonId, view: ViewKey, onPush: (push: Push) => void): () => void;
  me(person: PersonId): Promise<Me>;
}
```

Implementations: the core (in-process); `host/http`'s client (fetch, SSE parsed from the response
stream, so one implementation serves a page and a Node test); the scenario's counting wrapper over
either (posts, bytes up/down: instrumentation lives there only).

### Wire types (`host/wire.ts`)

Mirrors of the ista types they carry (`appkit/views.ista`, `appkit/drawing.ista`), converted at this
edge only.

- **Event** to a copy: `Edit{key, path, value}`, `Fetch`, `Press{path}`, `Answer{cached, value}`,
  `Props{props}`, `Mount`, `Redraw`, `Close`.
- **Report** from a copy: `{ patches: {path, node}[], needs, answers, draft, pressed }`.
- **PostBody:** `{ open: true }` | `{ events: Event[] }`.
- **Reply:** `Opened{snapshot, instance, events}` | `Answered{answers, outcome?}` | `Refused{why}`.
- **Outcome** of a press: `Refused{why}` | `Responded{value, taken}` | `Called{run, state}`. Typed;
  the scenario formats its log line from it.
- **Push:** `Props{props}` | `Close`, per view.
- **Me:** `{ person, pages: {name, title, view}[], inbox: {view, title, following, due?}[], chat:
  {view, title}[], notices: Notice[] }`. `following` separates To do from Following
  (`Place.Inbox.following`); `chat` lists the views placed `Here` by calls the person started;
  `Notice` is `{ view, title, at, kind: 'reminder' }`.

### HTTP mapping (`host/http`)

The person rides in the path, so the push stream needs no headers.

Paths are under the example's mount (`/hosted-app/api/`).

- `POST /people/:person/views/:view` → `Reply` as JSON. `Refused` is a 200 with its body: a domain
  outcome, not a transport error. Replies go as plain JSON: compressing them is left to what serves
  the backend (a platform's proxy), decided in P4 to keep the bridge to its budget.
- `GET /people/:person/views/:view/pushes?stream=:id` → `text/event-stream`, one `event: push` per Push,
  data its JSON; 409 for a person who hasn't opened the view.
- A post settles once the pushes it caused are handled, over HTTP as in-process: the client names each
  stream it opens (`?stream=`), and a post's reply carries `pushes-sent` (pushes written per named stream
  once the post was done), which the client waits for on its own streams.
- `GET /people/:person/me` → `Me`.
- Client: `host/http/client.ts` exports `httpTransport(base: string): Transport`; the page passes
  `"/hosted-app/api"` (relative URLs), a Node test its server's origin plus that path.
- An unknown person → 404. The backend runs in the hosting's one process (dev server or `start`) on a
  wall clock and a memory store (a restart loses cases).

### Client and page

- `host/client/`: the one tab, used by the scenario's headless browsers and the page. It refuses every
  extern but its copy's reports.
- The page loads the build at bundle time (Vite imports `build/whole.js` and the extern keys from its
  interface); the browser never fetches the program.
- `host/web/`: person picker from the directory, nav of `me.pages`, Inbox (To do, Following), chat
  views, notices, the selected view
  resumed in a tab and drawn by `appkit/renderer`. Synced states settle after their debounce, a
  page concern (keystroke timing, not protocol; the tab and scenario stay clock-free of it); pushes
  redraw; a closed view says so. `me` is re-read on a 5 s poll: the wire pushes per view only, and a
  person-level stream is not worth its endpoint at this scale.
- `appkit/renderer/`: the kit's node union is one TS type; its views are a typed table over it
  (`satisfies` a record keyed by node type), so a missing view fails to compile. Input and group sets
  derive from the union. Its own styling; nothing imported from FormBuilder.

## 3. Bridge and platform (supersedes §2's `host/` layout)

hosted-app is meant to plug into a real platform, which already has people, profiles and roles,
component designs, pages, an inbox, chat and schedules. The example keeps only thin mocks of those,
covering the leave story and nothing more, kept apart from the part an integration would keep:

```
examples/hosted-app/
  appkit/ leave/        ista, unchanged in role: app.ista and views.ista's externs are the seams
  bridge/               what an integration keeps: browser <-> server wiring of an ista app
  platform/             mocks of what the platform provides, replaced on integration
  scenario/             the scripted story, composing bridge and platform
  server.ts  index.html composition roots
```

- **bridge/**: loading and deploying the build; the server's copies of views and the door (open a
  view, post its events, push to it); the externs the ista app calls, handed to the platform; the
  browser tab that resumes and feeds a copy; the wire for views and its HTTP. It knows no person
  directory, no pages, inbox, chat or notices, no node type and no app rule.
- **Seam**: the bridge declares what it needs of a platform in one interface module, server side
  (who a person is, whether a person may open a view, where a placed view goes and when it closes,
  each a forward of the app's externs) and browser side (drawing a view's drawing). Its shape follows
  the app's ista seams, not one platform's.
- **platform/**: implements that interface as mocks: people and roles, `me` (pages, inbox,
  following, chat, notices) and its route, reminders and schedules on the clock, the component views
  and the page shell. Thin: what the story uses, no generality beyond it. appkit's ista rules
  (`admits`, `reaches`, `occursAfter`, `remindAt`) stay ista; the mocks call them.
- **Rules**: `bridge/` never imports `platform/`. `platform/` uses the bridge as a library through
  its public modules: `seam.ts`, `wire.ts`, `json.ts`, `variants.ts`, `program/`, `client/`, `http/`
  (its own routes beside the bridge's, through `handlerOf`) and `server/index.ts`; never the
  server's internals (`server/core`, `copies`, `door`), `copy-protocol.ts` or `serially.ts`.
  dependency-cruiser holds both. The seam is a protocol, not shared state: the platform is told of
  each view the app placed, updated or released as a read-only value, in order (`viewChanged`), so a
  platform in another process could be sent the same. Swapping the platform is writing another
  implementation of the seam, with no bridge edit.
- **Size**: `bridge/` is at most 1,000 non-test lines that are neither blank nor comment (about 1,650
  before this split).

## 4. App contract and snapshot sync (supersedes §3's wire and the bridge's events)

Research: `research/bridge-today.md`, `research/snapshot-transfer.md`, `research/json-diff.md`.
Plan review: zamane's points, decided by the human (plan.md § P5).

### The app contract is the host's only API

The host (bridge and platform) relies on one fixed ista package, the **app contract**, and on
nothing else an app or its framework defines. appkit is one library an app may build on; another
appkit, or two versions of it in two apps, needs no host change.

The contract holds exactly:
- **`App` and its slots**: the `const app` value read from the build's interface (`App`, `Page`,
  `Action`, `Schedule`, `Who`, `When`, `Rules`), today `appkit/app.ista`'s types. The slots are the
  only functions the host *starts*.
- **The component format**: the JSON shape of every component's props (today `kit/component.ista`'s
  `Node`) and of an input (which node, what value). The platform's component views render the
  format and send inputs; how a tree of it is built (hooks, computed) is the app's library's.
- **Open**: `open(view, person)`, the one way a view begins for a person, the same for a page and a
  placed view (a page is a view its slot places once per person). The server spawns the view's
  instance there, with the view's latest props.
- **The door**: the one function the host *calls into an existing instance*,
  `door(input, person) -> Drawing?`, whatever the instance is: a view, or a context awaiting
  something. Every click, edit or delivered value is an input; the host tells none apart. What an
  input means (an edit, a respond that resumes the showing code, a call that starts work, closing)
  is the instance's ista code's; a closed view draws a "closed" node like any other drawing.
- **The host externs**: what an app's code calls on the host, declared once: start a slot; deliver an
  input to another instance's door; `place(view, props, audience)` and `update(view, props)`, which
  give the host a shown view's latest props; `release(view)`, which only takes it off the person's
  listing (closing is props the view draws as closed); the store. The list is
  explicit and closed: each extern is declared in the contract with its contract documented beside
  it (what it does, who may call it, what it refuses), and the host binds exactly these, refusing
  any other extern a build names.

The contract declares types, signatures and externs only; no implementation an app could need to
replace (appkit's rules become a value an app passes to `App.rules`). The host's TypeScript mirrors
the contract and nothing else: no TS type names an appkit type, an event kind or an app's word
(`case-`, `starters`).

### Views are passive state, run only in the browser

A view is an instance the server spawns (so its first state is trusted) and then only stores. It is
passive: its state lives in its context constant and its one execution parks for good; an input is a
door call that updates the state and returns the drawing. No serve loop, no inbox, no `_report`.

Its synced document, one per (view, person), is `{ snapshot, drawing }` (its version travels in the
envelope, never inside the diffed value): the instance's
snapshot exactly as the runtime persists it to resume later, and the drawing the last door call
returned. Nothing else about a view crosses the wire; no TS reads inside a snapshot or an input.
appkit keeps no drawing diff of its own: the generic diff carries the drawing.

- **The browser runs it.** A tab restores the document and calls the door on the user's input, with
  no round trip per keystroke. The server never runs a view after spawning it, so it never runs
  state a browser wrote.
- **One version decides.** The tab posts `{ base, patch, calls }`; the server applies it only on
  the stored version. The only writers of a document are its one person's tabs, so a stale base
  means a second tab of that person committed first: the server answers with the current document,
  and the stale tab adopts it, dropping its unacknowledged inputs and calls. No replay; each call
  runs at most once, and only from an accepted post. Props and close are idempotent and lose nothing.
- **Results come back in the reply.** An accepted post answers `{ version, seq, results }`, one
  result per call: the call's outcome when its first activation ends (returned with its value, still
  running, refused, or panicked), a contract type. A query returns at once; an action that starts a
  workflow waiting days is "still running", and the view decides what that draws. The reply never
  waits past a first activation. The tab feeds each result to the door as an input and posts that
  commit as usual.
- **No security in views.** A view's state is untrusted. Its only way to the server is the calls it
  makes, which the tab sends with the post that committed them; the server runs each with the
  session's person, and each target checks that person itself: a slot by its `who`, an instance's
  door by its own code. A `deliver` reaches only a context the server runs (never a view) that was
  shown to the session's person; any other target is refused.
- **New props** go to a view as an input: the host's latest (from `place`/`update`, or a page's
  `load`) is fed when a tab opens it and pushed to tabs that have it open. A view nobody has open
  keeps its last drawing until it is opened. Each open feeds the latest props even when unchanged,
  so it costs one commit and one post: a known cost, kept, since skipping it would mean storing which
  props a document has seen.

| Moment | Who runs it | How it reaches the document |
|---|---|---|
| a view begins for a person | server: `open(view, person)` spawns it | first document stored |
| the person types or clicks | tab: door call | `{ base, patch, calls }` post |
| a call's result | server runs the call; tab feeds the result | reply `results`, then a post |
| new props, closing | showing code: `update`; tab feeds them | SSE push or on open, then a post |
| released | showing code: `release` | none: off the listing only |

### Wire

| Route | |
|---|---|
| `GET  .../views/:id` | the document |
| `POST .../views/:id` | `{ base, patch, calls }` → accepted `{ version, seq, results }`, or stale `{ version, document }` |
| `SSE  .../views/:id` | every accepted `{ base, patch }`, and the view's latest props |

`:id` names one (view, person). Every push carries one host-wide sequence number; an accepted reply
carries `seq`, the sequence its effects reached (a call's `update` pushes to other views). A post
settles once every stream the client listens on has handled pushes up to `seq`: one number, no
per-stream counters or stream names.

### Bridge layers

```
bridge/
  sync/     JSON documents by version: diff, apply (rfc6902), accept or refuse a base. Knows no Istalang.
  mirror/   an instance as a document: restore, call the door, take snapshot and drawing, adopt on refusal. Browser only.
  http/     the routes above, both ends.
```

- `sync` diffs with `rfc6902` (minimal array patches, RFC 6902 JSON, hardened apply; research
  `json-diff.md`), applying into a copy the receiver owns; a failed apply is a resync. Documents and
  patches go through the runtime's JSON codec, never `JSON.parse`/`stringify` (snapshot integers
  beyond 2^53 are bigints); the document holds the parsed snapshot, not its text.
- The server binds, for the contexts it runs, only the contract's externs, and runs no view.
- `bridge/` is at most 400 counted lines (§3's measure).

### Diff size (separate from correctness)

Raw consecutive snapshots of today's looping view differ by 40–143% of one, mostly the loop's
machinery (research `snapshot-transfer.md`); a passive view should leave mostly view state. Stable
ids or reach-order renumbering in the writer are later work, outside this task, taken up only if a
measurement of the passive view asks for them.

## What stays true

- The scenario's story (Sara requests, Ali approves, days left fall, Hana sees the team, a reminder
  shows, the yearly reset runs) holds in-process and over HTTP. Its transcript was pinned line for
  line through §3; §4 re-baselines it once, since the wire's lines change.
- `ista check` passes in `appkit` and `leave`, and `test/examples.slow.test.ts` really checks them (it
  passes trivially today, finding no root manifest).
- `src/live/browser-bundle.test.ts` is the one browser-bundle check; it covers the entries the client
  imports.
