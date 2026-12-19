---
description: raw findings on examples/hosted-app/bridge as it stands — every wire kind (name, payload, direction, producer/consumer), what runs where (server contexts, copies, the tab's runtime), every app/framework concept the bridge TS encodes with line counts, the generic plumbing that stays, and duplication/dead code met; read before redesigning the bridge around transferring a view instance's persisted snapshot plus a JSON diff
owner: tech-lead
status: active
last_updated: 2026-12-18
---

# The bridge today: research

Evidence only, no redesign. Paths are under `examples/hosted-app/` unless absolute. "Code lines" = neither
blank nor comment (the design §3 measure); bridge non-test total today: **986 code lines / 1,436 lines**
(budget 1,000, design.md §3 "Size").

## 0. Key facts for a "transfer the persisted state" redesign

- **A snapshot already crosses the wire once.** `Opened.snapshot` is the copy's first snapshot, read from
  the server's store after the activation that spawned it: `copy.first = store.readSnapshot(copy.instance)`
  (`bridge/server/copies.ts:34`); the tab writes it into its own store and resumes it:
  `store.writeSnapshots(new Map([[instance, snapshot]]))` (`bridge/client/tab.ts:85`). It is taken
  **before mount** on purpose: `Mount` "Sets the view up: a copy waits for it, so its first snapshot holds
  no graph" (`appkit/views.ista:35`). Everything after that crosses as typed events.
- **Snapshots are JSON text** (`InstanceStore.readSnapshot(instance) => string | undefined`,
  `src/runtime/store.ts:18`; zod format in `src/runtime/host/instances/snapshot/format.ts`), and mean
  something "only beside the Definition it names by hash" (format.ts banner). Server and tab deploy the
  same `world.build.live.compiled` (`bridge/program/world.ts:108-111`), so hashes agree.
- **The server's copy is committed after every activation anyway** (`program.activate` in
  `server/copies.ts:52`), so a current persisted state of every server copy exists at all times.
- **A path-keyed diff already exists, in ista**: `drawing.ista` `patches()` diffs `Map<String, json.Json>`
  path→node against the last drawing (`appkit/drawing.ista:52-62`), with `["_type": "Hidden"]` as the
  removal marker. `hooks.ista` `_at` sets a value at a dotted path in JSON (`appkit/hooks.ista:105-115`).
- Cost today (README table): opening the Leave page = 1 post, 28 B up, **7.5 KB down** (snapshot + events);
  a synced settle = 202 B up, 2 B down; whole scenario 22 posts, 1.5 KB up, 68.4 KB down.

## 1. Every message kind crossing browser ↔ server

### 1.1 Transport and HTTP routes (`bridge/wire.ts:114-126`, `bridge/http/server.ts:6-18`)

| Route | Direction | Body | Answer |
|---|---|---|---|
| `POST /people/:person/views/:view` | tab → server | `PostBody` JSON | `Reply` JSON, status 200 (also for `Refused`); header `pushes-sent: {streamId: count}` |
| `GET /people/:person/views/:view/pushes?stream=:id` | server → tab (SSE) | — | `event: push` / `data: <Push JSON>`; 409 if not opened, 404 unknown person |
| `GET /people/:person/me` | tab → platform | — | `Me` JSON (platform's own route, `platform/http/server.ts:3`, via the bridge's `handlerOf`) |

`Transport` = `post(person, view, body) → Reply` and `listen(person, view, onPush) → unlisten`. Implemented by
the in-process `Server` (`server/index.ts:24`), `httpTransport` (`http/client.ts:113`) and the scenario's
`counting` wrapper (`scenario/counting.ts:26`).

### 1.2 `PostBody` (tab → server), `wire.ts:74-75`

`{ open: true } | { events: Event[] }` — one post does two unrelated things; the reply type `Reply` is not
narrowed per body (see §5).

### 1.3 `Event` (tab → server inside `events`; server → tab inside `Opened.events`; also server-internal), `wire.ts:46-55`, mirror of `appkit/views.ista:32-45`

| Kind | Payload | Produced by | Consumed by | Encodes |
|---|---|---|---|---|
| `Props` | `props: Json` | server: `door.ts:106-107` (open), `core.ts:104` (`_update` extern → push) | both copies' `serve` loop (`views.ista:82,92`) | props / remount |
| `Mount` | — | server `door.ts:110,120` | `serve` (`views.ista:83`) | copy lifecycle |
| `Edit` | `key, path, value: Json` | tab `tab.ts:157`; server `door.ts:113-115` (draft → `Edit` with `path: ''`) | `hooks.edit` (`views.ista:96-98`) | state keys `#n`, dotted field path |
| `Answer` | `cached, value: Json` | `copy-protocol.ts:21-22` (`answerEvents`), used by `door.ts:120` and `tab.ts:164` | `hooks.answer` (`views.ista:99-101`) | query cache key `"<run> <argJSON>"` (`hooks.ista:216`) |
| `Fetch` | — | tab `tab.ts:163`; server `door.ts:111` | server copy only (`views.ista:102-113`) | queries |
| `Press` | `path` | tab `tab.ts:185` | server copy (`views.ista:114-119`) | buttons |
| `Redraw` | — | server `door.ts:110` (re-open of a mounted copy) | server copy (`views.ista:120-122`) → patches + draft | resume |
| `Close` | — | server `core.ts:109` (`dispose` extern → push) | both copies (`views.ista:123`) ; `view-pane.tsx:167` | view released |

### 1.4 `Reply` (server → tab, answer to a post), `wire.ts:93-109`

| Kind | Payload | Produced | Consumed |
|---|---|---|---|
| `Opened` | `snapshot: string, instance: string, events: Event[]` | `door.ts:116-121` | `tab.ts:138-148` |
| `Answered` | `answers: Record<cacheKey, Json>`, `outcome?: Outcome` | `door.ts:140-144` | `tab.ts:164` (answers), `view-pane.tsx:37-41`, `scenario/visitor.ts:34-38` (outcome) |
| `Refused` | `why: string` | `seam.ts:56` `refused()`, used in `door.ts:49,76,104,132,135`, `platform/index.ts:44,47` | `tab.ts:140`, `view-pane.tsx:117` |

`Outcome` (`wire.ts:80-91`): `Refused{why}` | `Responded{value, taken}` | `Called{run, arg, state: CallState}`;
`CallState` = `'returned'|'panicked'|'unanswered'|'running'` (`wire.ts:78`). Produced `door.ts:44-63`; worded
in `platform/web/view-pane.tsx:24-34` and `scenario/visitor.ts:27-31`.

### 1.5 `Push` (server → tab over `listen`/SSE), `wire.ts:111-112`

`Extract<Event, 'Props' | 'Close'>`. Recorded by the `_update`/`dispose` externs (`core.ts:104,109`),
delivered after each serial run by `deliverPushes` to every **server** copy of the view, then every listener
(`copies.ts:74-85`). Tab feeds it to its copy (`tab.ts:145-147`); the page reads `Close` to draw inert
(`view-pane.tsx:166-170`).

### 1.6 Ista-side shapes the TS mirrors by hand

| TS (bridge) | ista source |
|---|---|
| `Event` `wire.ts:47-55` | `enum Event` `views.ista:32-45` |
| `Pressed` `wire.ts:58-61` | `enum Pressed` `views.ista:48-51` |
| `Report` `wire.ts:64-72` | `struct Report` `views.ista:53-60` |
| `Person`, `Viewer` `wire.ts:33-42` | `people.ista:7,10` |
| `Patch`, `DrawnNode` `client/drawing.ts:12-20` | `struct Patch` `drawing.ista:9` |
| `Doors` `program/world.ts:21-24` | `struct Doors` `views.ista:265-269` |
| `Input` `tab.ts:31-35` | `drawInput`'s `key/path/syncMs` `kit/input.ista:23-26` (also mirrored again in `platform/components/nodes.ts:22-32`) |
| `PlacedView.place: Json` | `enum Place` `views.ista:145-147` (platform mirrors it as `Place`, `platform/inbox.ts:20-27`) |
| `{ _type: 'Open', viewer }`, `{ _type: 'Respond', by, at, value }` `door.ts:55,78` | `enum Delivery` `views.ista:241-245` (server-internal, not on the wire) |

### 1.7 Server-internal calls into the program (not on the wire, but bridge TS)

- `doors.feed(events)` in a copy's instance (`copies.ts:70`, `tab.ts:113`).
- `doors.deliver(key, Open{viewer})` in the showing context (`door.ts:78-79`) → `begin` → `spawn serve`.
- `doors.deliver(key, Respond{by, at, value})` (`door.ts:53-56`).
- `slot.open` (`openPage<P>`) in context `page:<page>:<person>` with `[viewer, props]` (`door.ts:87-91`).
- `run` in a new context `case-<n>` with `[viewer, arg]` (`door.ts:32-37`), for `Call` presses and
  `Server.call` (actions).
- `Server.start(ctx, run, args)` for schedules (`server/index.ts:84-85`, used by `platform/duties.ts:73`).

## 2. What runs where

**Server** (`server/index.ts:46-56`): one runtime, `deploy(world, memoryStore())`, every call serialized
(`serially`, `index.ts:57-64`). Externs = the five appkit view externs (`core.ts:79-128`) + the platform's
(`platform/index.ts:31-36`: table store + installation data). Instances there:
- **Showing contexts**: `case-<n>` (actions, `Call` presses; `door.ts:33`), `schedule:<name>:<time>`
  (`duties.ts:73`), `page:<page>:<person>` (pages; ctx = view key, `door.ts:87`). They hold `_Door`s per
  created view (`views.ista:153-162`).
- **Copies**: one instance per (view, person), spawned by `serve` (`views.ista:70-123`), registered by the
  `_began` extern (`core.ts:112-119`). The server copy is the authority: runs queries (`Fetch`), decides
  presses from its own drawing (`drawing.ista:66-72`), keeps synced states (the draft).
- **Live starts outside the deployed runtime** (platform): page `load` (`platform/index.ts:49`) and every
  rule (`platform/app/rules.ts:46`) via `build.live.start`, all externs refusing.

**Browser** (`client/tab.ts:68-127`): one runtime per tab per person (`deploy(world, memoryStore())`), same
build bundled in (`program/page.ts`). Holds resumed copies only. Externs: all refusing (`refusingExterns`)
except `_report`, captured into a closure (`tab.ts:72-78`).

**How a view is spawned**: `views.create` registers a `_Door` with a `begin` closure capturing the view fn
and key (`views.ista:178-195`); `place` calls `_place` → bridge records `PlacedView` (`core.ts:83-101`).
When a person posts `open`: bridge checks `platform.reaches` (`door.ts:75`), activates the showing context's
`deliver(key, Open(viewer))` (`door.ts:78-79`) → `begin` → `spawn serve(key, viewer, view, props)`
(`views.ista:186-188`) → `_began` → after the activation, the bridge reads its first snapshot
(`copies.ts:32-35`). A page has no showing code: bridge asks `platform.opens` (`door.ts:82`) → start key
`openPage<P>` in `page:<page>:<person>` → `spawn views.serve` (`pages.ista:25-31`). Yes, each copy is a
separate spawned instance (a workflow of its own).

**Open handshake** (`door.ts:96-122`): server copy fed `[Props?, Mount|Redraw, Fetch]`; reply carries the
first snapshot plus `[Props?, Mount, Edit(draft…), Answer(…)]` for the tab to replay on its resumed copy
(`tab.ts:143-144`).

**How the browser draws**: every feed's `Report.patches` (path → node JSON) is applied to a `Map` drawing
(`client/drawing.ts:24-34`, `tab.ts:118-120`), version bumped, subscribers notified (`tab.ts:121-123`);
React redraws via `useSyncExternalStore` (`view-pane.tsx:147`) and renders each node by `_type`
(`platform/components/views.tsx`, `nodes.ts:40-57`).

**User input** (`view-pane.tsx:148-157`, `tab.ts:151-186`):
- Edit → `Edit` fed to the browser copy (patches locally), kept in `pending` by `key path`, flagged synced
  iff the drawn input's `syncMs !== null`. If the report `needs` a query: post all pending + `Fetch`, feed
  the `Answer`s back (`tab.ts:160-168`).
- Synced debounce lives in the platform page (`view-pane.tsx:62-84`, `syncMs` per state); firing calls
  `tab.settle` → post synced pending `Edit`s (`tab.ts:175-181`). Leaving the view settles at once
  (`view-pane.tsx:120-125`).
- Press → post all pending + `Press(path)` (`tab.ts:184-185`); the browser copy never sees the press.

**Actions/queries reaching server logic**:
- Query: server copy on `Fetch` runs `hooks.runner(need.run)` through `runtime.delegate(live async fn…)`
  (`views.ista:102-113`); answers return in `Answered.answers`.
- Press `Respond`: `door.ts:46-58` → `deliver(key, Respond{by, at, value})` in the showing context; the
  awaiting `views.show`/`next` resumes (`views.ista:232-238`).
- Press `Call`: `door.ts:59-62` → `call` → new `case-<n>` context with `[viewer, arg]`.
- Actions from outside (assistant, tests): `Server.call(person, run, arg)` (`index.ts:83`).

## 3. App/framework knowledge in bridge TS, per file and concept

Per file (lines / code lines), with what it knows:

| File | Lines | Code | App/framework knowledge |
|---|---:|---:|---|
| `wire.ts` | 126 | 73 | `Event`(8 kinds), `Pressed`, `Report`, `Outcome`, `CallState`, `Reply`, `Push`, `PostBody`, `Person`, `Viewer` — all but `Json`, `PersonId`, `ViewKey`, `Transport` |
| `copy-protocol.ts` | 22 | 12 | all: report merging, `Answer` events |
| `seam.ts` | 66 | 31 | `PlacedView` (place/title/props/closed/starter/ctx/at), `Opening` (pages), `opens`, `reaches`, `viewChanged`, `viewer` |
| `server/core.ts` | 129 | 91 | all: `Copy`, the five appkit externs by name (`views._place(`, `views._update(`, `views.dispose(`, `views._began(`, `views._report(`), starters, `changedNow/begunNow/pushed` |
| `server/door.ts` | 154 | 130 | all: open/reach/page opening, `Mount`/`Redraw`/`Fetch` choreography, draft→`Edit`, press carry-out (`Respond`/`Call`), `case-` contexts |
| `server/copies.ts` | 85 | 60 | `ended` (first snapshot, `viewChanged`), `feed`, `deliverPushes`; `activate`/`inOrder` generic |
| `server/index.ts` | 87 | 64 | `call`/`start`, `NotOpened`, `knownTo`; composition generic |
| `client/tab.ts` | 140 code / 192 | 140 | `Input` (key/path/syncMs), pending edits, `edit`/`settle`/`press`, `needs`→`Fetch`, `_report` capture; generic: resume, feed serial, subscribe/version |
| `client/drawing.ts` | 34 | 19 | drawing patch format, `Hidden` sentinel |
| `program/world.ts` | 111 | 71 | `Doors` and `'/lib/appkit/views.doors'` (L20-24, 30, 58); rest generic |
| `program/node.ts`, `page.ts` | 23, 32 | 13, 22 | none (build loading) |
| `http/client.ts`, `http/server.ts` | 153, 168 | 115, 121 | path shape `/people/:p/views/:v`, typed `PostBody`/`Reply`/`Push`; otherwise generic |
| `json.ts`, `serially.ts`, `variants.ts` | 14, 16, 24 | 4, 8, 12 | none (`isoAt` is a `Time` helper) |

Per concept (line ranges, total lines incl. comments; overlaps noted). "Fate" = whether a snapshot+diff
transfer alone would remove it, as the evidence suggests — not a redesign.

| Concept | Where | ≈ Lines | Fate under snapshot+diff transfer |
|---|---|---:|---|
| Copy event protocol to the browser (`Props`/`Mount`/`Redraw` replay, `Opened.events`, `Report` merge, `_report` capture in the tab) | `wire.ts:46-72`, `copy-protocol.ts`, `door.ts:96-122`, `tab.ts:71-77,108-125`, `copies.ts:67-72`, `core.ts:20-28,120-127` | ~120 | disappears tab-side: the tab would take the server copy's state instead of replaying events |
| Drawing patches (`Patch`, `Hidden`, `applyPatch`) | `client/drawing.ts`, `tab.ts:118-120`, `wire.ts:65` | ~40 | disappears if the drawing (`Mounted._drawn`) is part of the transferred state and diffed generically |
| Synced states / draft (`Input.syncMs`, `pending`, `settle`, `Report.draft`, draft→`Edit`) | `tab.ts:27-35,42-43,55-65,151-181`, `door.ts:113-115`, `wire.ts:69-70` | ~60 | the upload direction remains (browser→server edits still need authority); the draft→`Edit` replay disappears (state carries it) |
| Queries (`needs`, `Fetch`, `Answer`, `answers`) | `tab.ts:160-168`, `door.ts:111,120,142`, `copy-protocol.ts:20-22`, `wire.ts:66-68,104` | ~30 | the `Answer` delivery disappears (answers live in `Hooks.results`, so in the state); the request (`Fetch`) still needs a way up |
| Presses (`Press`, `Pressed`, `Outcome`, `CallState`, `carriedOut`, `case-` contexts, starters) | `wire.ts:57-61,77-91`, `door.ts:31-63,124-145`, `tab.ts:183-185`, `index.ts:26-28,83`, `core.ts:48-49,90` | ~95 | not removed by transfer: a press is an authority decision; `Outcome` wording types could move into ista/state |
| Placement & lifecycle (`_place`/`_update`/`dispose` externs, `PlacedView`, `viewChanged`, `Push` Props/Close, `deliverPushes`, `changedNow`) | `core.ts:64-111`, `seam.ts:20-35,50`, `copies.ts:36-41,74-85`, `wire.ts:111-112` | ~95 | `Push` Props/Close disappear (a state diff carries props and the loop's end); placement→platform seam stays (it is server-side, not wire) |
| Opening (reach check, `Open` delivery, pages' `opens`/`Opening`, first snapshot) | `door.ts:65-94`, `seam.ts:37-49`, `copies.ts:32-35` | ~50 | stays (server-side authority), simplified: reply becomes "the state" |
| People (`Person`, `Viewer`, `viewer`, `UnknownPerson`, `knownTo`) | `wire.ts:30-42`, `seam.ts:44-45,58-66`, `index.ts:41-44` | ~30 | stays (auth); `Person`/`Viewer` mirrors could be decoded from ista |
| appkit constants/extern names (`Doors`, `views.doors`, `externKey(…, 'views._…(')`) | `world.ts:20-24,30,58`, `core.ts:80-112`, `tab.ts:74` | ~15 | stays in some form (some door/extern names are needed) |

## 4. Generic plumbing that remains anyway

- **HTTP transport** (`http/client.ts` 153, `http/server.ts` 168): `fetched`, `streamProgress`
  (subscribed/handled counters), `readPushes` (SSE via `eventsource-parser`), the `pushes-sent` handshake
  ("a post settles once the pushes it caused are handled", `client.ts:8-12`), `handlerOf`, `sendJson`,
  `errorStatus`, `streamPushes`, `postCounted`. Only route shapes and the `PostBody`/`Reply`/`Push` type
  names are protocol-specific.
- **Build/world** (`program/node.ts`, `page.ts`, `world.ts` minus `Doors`): `buildOf`, `constantOf`,
  `externKey`, `refusingExterns`, `World`, `idCounter`, `deploy`.
- **Runtime activation**: `activate` + `inOrder` (`copies.ts:17-65`), the tab's `deploy`/resume
  (`tab.ts:68-86`), `serially.ts`.
- **Utilities**: `json.ts` (`jsonText`), `variants.ts` (`byType`, mostly for platform/scenario; bridge uses it
  only in `door.ts:139`).
- **Transport interface shape** (`post`/`listen`), `UnknownPerson`, `NotOpened`, the listener registry
  (`index.ts:73-82`).
- Rough size of what is plainly generic: http ~236 code lines, program ~106, activation/serial ~30, utils
  ~24 → **≈ 400 of 986 code lines**.

## 5. Duplication, double standards, dead code met

1. **Hand mirrors of ista types** (derive-never-mirror): `Event`, `Pressed`, `Report`, `Person`, `Viewer`,
   `Patch`, `Doors`, `Input`, `Place`, `Delivery` (table §1.6). `Input`'s `key/path/syncMs` is mirrored twice
   (`tab.ts:31-35` and `platform/components/nodes.ts:22-32`).
2. **Three `Refused` shapes**: `Pressed.Refused`, `Outcome.Refused`, `Reply.Refused`, identical
   `{_type:'Refused', why}` (`wire.ts:61,82,107`); `door.ts:45` passes one through as another.
3. **`Reply` not narrowed per `PostBody`**: a press can never get `Opened` and an open never `Answered`, yet
   handlers cover both: `pressMessages.Opened: () => undefined` (`view-pane.tsx:40`),
   `pressLines.Opened: () => 'opened'` (`visitor.ts:37`), `unreachable(view, reply._type)` (`tab.ts:140,190-192`).
4. **Two `_report` collectors**: server `copy.reports` via `viewExterns` (`core.ts:120-127`) and the tab's
   closure `reports` (`tab.ts:71-77`), each followed by `mergedReports`.
5. **Two activation paths**: server `activate` (`copies.ts:45-65`, ids `c<n>`) and the tab's inline
   `program.activate` (`tab.ts:112-116`, ids `b<n>`).
6. **Props reach server copies two ways**: as a `Push` from `_update` (`core.ts:104`, `copies.ts:78-80`)
   and as a leading `Props` event on open when `placed.props` is set (`door.ts:80,106-107`); pages use a
   third: `opens` returns props each visit and `began.value` decides whether to send them (`door.ts:82-93`).
7. **Draft round-trip**: the server copy reports `draft` (`views.ista:122`), the bridge re-encodes it as
   `Edit{path:''}` events (`door.ts:113-115`) for the tab to replay — state turned into events and back.
8. **Punning sentinel**: `Hidden` is a node `_type` and the removal marker of a patch
   (`drawing.ista:60`, `client/drawing.ts:6-7,25`, `component.ista:52-53` also draws it as a node).
9. **Dead parameter**: `_place`'s `once` is ignored in TS (`core.ts:86` `_once`); `once` is handled in ista
   (`views.ista:202`).
10. **Misplaced helpers**: `isoAt` (a `Time` helper) in `json.ts:14`; `refused()` (a wire constructor) in
    `seam.ts:56`; `wire.ts:15` imports `Patch` from `client/drawing.ts` (contract depending on a client;
    already filed and dropped in `debts.md:14`).
11. **App-specific naming in the bridge**: action/press contexts are named `case-<n>` (`door.ts:33`), the
    leave app's word for its process (`leave/ista/process.ista:1-2`).
12. **Chat semantics leak into the bridge**: `starters` / `PlacedView.starter` exist only so the platform
    can decide who a `Here` view reaches (`core.ts:11-12,90`, `platform/inbox.ts:45-46`).
13. **Test-only surface**: `Server.state` (`placed`, `copies`) and `Server.store` are exposed for the scenario
    (`index.ts:11-12,29-30`, `scenario/scenario.ts:123-131,205`).
14. **Already filed, dropped pending this rewrite** (`debts.md:11-15`): three hand-built `World`s with their
    own `SEED_BYTES`; two routing idioms (segment split in `http/server.ts:120` vs regex in
    `platform/http/server.ts:11`); `served` kit duplicated in `server.slow.test.ts`.
15. **Bridge tests import platform/scenario** (`http/http.slow.test.ts:8-11`): allowed, since
    dependency-cruiser excludes test files (`/.dependency-cruiser.mjs:272`), but it means the bridge has no
    test independent of the leave app and the mock platform.
