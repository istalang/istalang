---
description: raw inventory of examples/hosted-app's TypeScript as it stands at e0fa24a36 — every .ts/.tsx file's purpose, code lines, imports, importers and exports; each responsibility classed as intrinsic ista execution, snapshot-sync protocol, HTTP, platform mock, React UI or test scaffolding; how the build is made and loaded on Node and in the page; every extern bound; the renderer seam; the seam/wire/contract types in full; the tests; the page; duplication and dead code met. Read before redesigning the host as one small execution host linked by messages
status: active
last_updated: 2026-12-19
tags: [hosted-apps, research, bridge, platform, inventory, typescript]
---

# hosted-app's TypeScript today: inventory

Evidence only, no redesign. Paths are under `examples/hosted-app/` unless absolute. Commit `e0fa24a36`.

**Code lines** = lines that are neither blank nor start with `//`, `/*`, `*` or `*/`
(`grep -vE '^\s*$|^\s*//|^\s*/?\*'`), so JSDoc and banners are excluded. Total lines in parentheses.

| Group | Code lines |
|---|---|
| All `.ts`/`.tsx` (58 files) | **4,054** |
| `bridge/` non-test | 1,135 |
| `platform/` non-test | 1,057 |
| `main.tsx` + `server.ts` + `prepare.ts` | 76 |
| Tests, test kits, `scenario/` | 1,786 |

(`docs/work/hosted-app/research/bridge-today.md` measured the bridge at 986 on 2026-12-18 with a
different comment rule; the figures here are all on the one rule above.)

---

## 1. Per file

Legend for classes (section 2): **a** intrinsic to running ista code, **b** snapshot-sync / door /
calls protocol, **c** HTTP transport and sessions, **d** platform mock, **e** React UI, **f** test
scaffolding.

### bridge/

#### `bridge/contract.ts` — 79 (116) — class a/b
The app contract (`contract/*.ista`) as TS reads it: JSON, person/viewer, the door's
`Input`/`Output`/`Call`/`Outcome`, `Who`, the `app` constant's slots (`AppSlots`), plus `isoAt`.
- Imports: none.
- Importers: seam, wire, program/calls, program/world, server/{index,running,calls}, mirror/{index,view},
  server.slow.test, forged.slow.test, platform/{index,installation,store,inbox,me,duties},
  platform/app/{rules,slots}, platform/components/{profiles,views,views.test}, platform/http/{client,server},
  platform/web/{app,view-pane}, scenario/{scenario,counting,visitor}.
- Exports: `type Json`, `type PersonId = string`, `const isoAt: (at: bigint) => string`,
  `interface Person`, `interface Viewer`, `type ViewKey = string`, `type Outcome`, `type Input`,
  `type Call`, `interface Output`, `type Who`, `interface AppSlots`. (Full text in §6.)

#### `bridge/seam.ts` — 34 (74) — class b/d boundary
What the bridge needs of a platform, server side. Full text in §6.
- Imports: `./contract.ts` (Json, PersonId, Viewer, ViewKey, Who), `./program/world.ts` (HostExterns), `./wire.ts` (Refused).
- Importers: server/{index,running,calls}, http/server, platform/{index,installation,inbox}, me.slow.test.
- Exports: `interface PlacedView`, `interface Platform`, `const refused: (why: string) => { _type: 'Refused'; why: string }`, `class UnknownPerson extends Error { readonly person: PersonId }`.

#### `bridge/wire.ts` — 46 (78) — class b
Types of the tab↔server wire: a view's document, open/post/push, `Transport`. Full text in §6.
- Imports: `./contract.ts`, `./sync/document.ts` (Patch).
- Importers: seam, server/{index,running,posted}, mirror/{index,view}, http/{client,server,served.test-kit},
  view.slow.test, server.slow.test, forged.slow.test, platform/web/{app,app.slow.test}, scenario/{scenario,counting,visitor}.
- Exports: `interface ViewDocument`, `interface Opened`, `interface Refused`, `interface Posted`, `type PostReply`, `type Push`, `interface Transport`.

#### `bridge/serially.ts` — 8 (16) — class a
A promise queue: one activation at a time over a runtime ("an activation's externs record into state its end reads").
- Imports: none. Importers: server/index, mirror/index.
- Exports: `function serially(): <T>(run: () => Promise<T>) => Promise<T>`.

#### `bridge/program/world.ts` — 70 (115) — class a
The build (`Build`: live program, extern keys, `app` slots), reading the interface files (`buildOf`),
extern-binding helpers, the `World` (build, clock, id source, seed) and `deploy`.
- Imports: `istalang/clock` (Clock), `istalang/live` (LiveProgram, LiveStart), `istalang/runtime` (createRuntime), `istalang/stdlib` (stdNatives), `istalang/store` (InstanceStore), `../contract.ts` (AppSlots).
- Importers: nearly every bridge/platform/scenario module and main.tsx, server.ts.
- Exports:
  - `interface Build { live: LiveProgram; externs: readonly string[]; app: AppSlots }`
  - `function buildOf(live: LiveProgram, whole: unknown, wiring: unknown): Build`
  - `type HostExterns = NonNullable<LiveStart['externs']>`
  - `function externsByName(build: Build, byName: Readonly<Record<string, HostExterns[string]>>): HostExterns`
  - `const refusingExterns: (build: Build, who: string) => HostExterns`
  - `interface World { build: Build; clock: Clock; nextId: () => number; seed: Uint8Array }`
  - `function idCounter(): () => number`
  - `const deploy: (world: World, store: InstanceStore) => …` (`createRuntime({ natives: stdNatives, store, clock, seed }).deploy(world.build.live.compiled)`)
- Constants: `APP_CONSTANT = '/pkg/app.app'`, `CONTRACT = '/lib/contract/'`.

#### `bridge/program/calls.ts` — 61 (81) — class a
Running the program: a live start mapped to `Outcome` (`liveOutcome`), and one call in an instance (`callIn`).
- Imports: `istalang/json` (decodeJson), `istalang/refusal` (Refusal), `../contract.ts`, `./world.ts`.
- Importers: server/{running,calls}, mirror/index, platform/app/live.
- Exports:
  - `async function liveOutcome(world: World, key: string, args: readonly unknown[], externs: HostExterns): Promise<Outcome>` — `world.build.live.start({function, arguments, externs, clock, seed})`; `finished` → `Returned(decodeJson(ended.text))`, else `Panicked`; a `Refusal` thrown → `Refused(message)`.
  - `interface InstanceCall { start: string; args: readonly unknown[]; create?: boolean }`
  - `async function callIn({ world, program, externs }: Running, instance: string, call: InstanceCall): Promise<{ outcome: Outcome; spawned: readonly string[] }>` — `program.activate(instance, { call: { id: 'c'+nextId, start, arguments, create }, externs, now })`; answer `returned` → `Returned(value)`, none → `Running`, else `Panicked`.

#### `bridge/program/node.ts` — 32 (49) — class a
Building an app on disk (two `ista build`s) and loading a build in Node.
- Imports: `node:child_process`, `node:fs`, `node:path`, `node:url`, `istalang/live` (type), `./world.ts`.
- Importers: prepare.ts, server.ts, scenario/run.ts, node.test-kit, server.slow.test.
- Exports: `const buildFolder = join(import.meta.dirname, '../../build')`, `function buildApp(app: string, out: string): void`, `async function loadBuild(folder: string): Promise<Build>`.

#### `bridge/program/page.ts` — 22 (32) — class a
The build as the page bundles it: Vite `import.meta.glob` of `../../build/whole.js` and `../../build/*.json`, eager.
- Imports: `istalang/live` (type), `./world.ts`. Importers: main.tsx.
- Exports: `const pageBuild: Build`.

#### `bridge/program/node.test-kit.ts` — 35 (52) — class f
Builds the leave app (via `npm run hosted-app:prepare -- <folder>`) and the stub app into temp folders under `build/`, loads them once per worker.
- Imports: `node:child_process`, `node:fs`, `node:path`, `./node.ts`, `./world.ts`.
- Importers: every `*.slow.test.*` of the example.
- Exports: `function prepare(folder: string): void`, `function leaveBuild(): Promise<Build>`, `function stubBuild(): Promise<Build>`.

#### `bridge/sync/document.ts` — 25 (57) — class b
JSON documents kept in step by version; RFC 6902 diffs (`rfc6902`), boxed one level down; canonical form via `istalang/json`.
- Imports: `istalang/json`, `rfc6902`. Importers: wire, server/{index,running}, mirror/view, document.test.
- Exports: `type Patch = readonly Operation[]`, `interface Versioned<D> { version: number; document: D }`, `const canonical: <T>(value: T) => T`, `const diff: (from: unknown, to: unknown) => Patch`, `function applied<D>(document: D, patch: Patch): D | undefined`, `function accepted<D>(stored: Versioned<D>, base: number, patch: Patch): Versioned<D> | undefined`.

#### `bridge/server/index.ts` — 141 (182) — class a (open/spawn) + b (docs, post, listen, pushes)
The server: contexts and every person's document; implements `Transport` plus `call`/`start`.
- Imports: `istalang/json`, `istalang/store` (memoryStore), `../contract.ts`, `../program/world.ts` (deploy, World), `../seam.ts`, `../serially.ts`, `../sync/document.ts` (accepted), `../wire.ts`, `./calls.ts` (runCall), `./posted.ts` (postedOf), `./running.ts`.
- Importers: server.ts, http/{server,served.test-kit}, platform/duties, me.slow.test, forged.slow.test, app.slow.test, scenario/scenario.
- Exports:
  - `interface Server extends Transport { call: (person, run, arg: Json) => Promise<Outcome>; start: (ctx: string, run: string, args: readonly Json[]) => Promise<Outcome>; store: Core['store']; state: Pick<Core['state'], 'placed' | 'docs'> }`
  - `class NotOpened extends Error`
  - `function createServer(world: World, platform: Platform, failed: (error: Error) => void): Server`
- Internals: `open` (page → `activate(view, {start: opens.start, args: [viewer, props], create})`; else `platform.reaches`; then `spawned`), `spawned` (activate placing ctx with `app.views.open(view, viewer)`, read the spawned instance's snapshot, doc v1 with `drawing: {}`), `post` (`postedOf`, `accepted`, queue a `Patch` push, `runCall` each call), `running` (serial turn then flush `state.queued` to listeners).

#### `bridge/server/running.ts` — 92 (131) — class a (activation, place externs) + b (Doc, listeners, queued pushes)
Server state, one activation in a context, contract/places externs recording into state, `viewChanged` after each activation.
- Imports: `istalang/store` (type), `../contract.ts`, `../program/calls.ts` (callIn, InstanceCall), `../program/world.ts`, `../seam.ts` (types), `../sync/document.ts` (Versioned), `../wire.ts` (Push, ViewDocument).
- Importers: server/{index,calls}, forged.slow.test.
- Exports: `interface Doc extends Versioned<ViewDocument> { instance: string }`, `const emptyState: () => { placed; docs; listeners; starters; changed; queued }`, `type ServerState`, `interface Core { world; platform; externs; store; program; state; failed }`, `function serverExterns(world: World, state: ServerState, platform: Platform): HostExterns`, `async function activate(core: Core, ctx: string, call: InstanceCall)`.

#### `bridge/server/calls.ts` — 56 (82) — class b (Call.Start/Deliver gating) touching a
What a view's `Call` does on the server, for the posting person: `Start` an action (new context `call-N`, starter remembered) or query (live), gated by `platform.admits`; `Deliver` to the placing context's door as `Input.Delivered`, gated by `platform.reaches`.
- Imports: `../contract.ts`, `../program/calls.ts` (liveOutcome), `../program/world.ts` (refusingExterns), `../seam.ts` (refused), `./running.ts`.
- Importers: server/index.
- Exports: `async function runCall(core: Core, person: PersonId, call: Call): Promise<Outcome>` (a throw → `core.failed(...)`, outcome `Panicked`).

#### `bridge/server/posted.ts` — 16 (31) — class b
Zod check of a post's shape.
- Imports: `zod`, `../wire.ts`. Importers: server/index, http/server.
- Exports: `class Malformed extends Error`, `function postedOf(value: unknown): Posted`.

#### `bridge/mirror/index.ts` — 81 (110) — class a (tab runtime, door call) + b (open/share/restore/post wiring)
A tab: one person's runtime over a memory store; the door call; one shared `OpenedView` per view key.
- Imports: `istalang/json`, `istalang/store` (memoryStore), `../contract.ts`, `../program/calls.ts` (callIn), `../program/world.ts` (deploy, refusingExterns), `../serially.ts`, `../wire.ts`, `./view.ts`.
- Importers: platform/web/{app,view-pane}, scenario/visitor, view.slow.test, server.slow.test.
- Exports: `type Tab = ReturnType<typeof createTab>`, `function createTab(world: World, transport: Transport, person: PersonId, onFailed: (error: unknown) => void): { open: (view: ViewKey) => Promise<OpenedView | Refused> }`.
- The door: `callIn({world, program, externs: refusingExterns(build,'A view')}, instance, { start: world.build.app.views.door, args: [input] })`; non-`Returned` throws.

#### `bridge/mirror/view.ts` — 209 (287) — class b
A view open in a tab: `at`/`latest` documents, phases `Idle|Posting|Behind|Unsent`, one post in flight, stale adopt, push handling, input → door → diff → post.
- Imports: `../contract.ts`, `../sync/document.ts` (applied, canonical, diff, Versioned), `../wire.ts`.
- Importers: mirror/index, platform/web/view-pane, scenario/visitor.
- Exports:
  - `interface OpenedView { _type: 'Open'; drawing: () => Json; version: () => number; subscribe: (listener: () => void) => () => void; input: (input: Input) => Promise<string | null>; settled: () => Promise<void>; close: () => void }`
  - `interface Link { door: (input: Input) => Promise<Output>; snapshot: () => Json; restore: (snapshot: Json) => void; post: (posted: Posted) => Promise<PostReply>; listen: (onPush: (push: Push) => void) => () => void; turn: <T>(run: () => Promise<T>) => Promise<T>; onFailed: (error: unknown) => void }`
  - `async function openedView(link: Link, opened: Opened): Promise<OpenedView>`

#### `bridge/http/client.ts` — 66 (89) — class c
`Transport` over fetch; pushes read from an SSE stream via `eventsource-parser`; a post waits until this transport's streams are subscribed.
- Imports: `eventsource-parser/stream`, `istalang/json`, `../wire.ts`. Importers: main.tsx, platform/http/client, served.test-kit.
- Exports: `async function fetched(url: string, init?: RequestInit): Promise<Response>`, `function httpTransport(base: string): Transport`.

#### `bridge/http/server.ts` — 97 (133) — class c
`Server` as a Node request handler: `GET /people/:p/views/:v` → `Opened|Refused`, `POST` same → `PostReply`, `GET …/pushes` → SSE; 404 `UnknownPerson`, 409 `NotOpened`, 400 `Malformed`.
- Imports: `node:http` (types), `node:stream/consumers`, `istalang/json`, `../seam.ts`, `../server/index.ts`, `../server/posted.ts`, `../wire.ts`.
- Importers: server.ts, platform/http/server, served.test-kit.
- Exports: `type RequestHandler`, `interface Call { request: IncomingMessage; response: ServerResponse }`, `const OK = 200`, `function sendJson(response, status, value): void`, `function matched(path: RegExp, { request }: Call): Readonly<Record<string, string | undefined>> | undefined`, `function handlerOf(answer: (call: Call) => Promise<boolean>): RequestHandler`, `function httpHandler(server: Server): RequestHandler`.

#### `bridge/http/served.test-kit.ts` — 41 (54) — class f
A `Server` served on a free local port, optional push-stream delay.
- Imports: `node:http`, `node:net`, `../server/index.ts`, `../wire.ts`, `./client.ts`, `./server.ts`.
- Importers: http.slow.test, scenario.slow.test.
- Exports: `interface Served { base; transport; close }`, `async function served(server: Server, holdPushes = 0): Promise<Served>`.

### platform/

#### `platform/index.ts` — 51 (64) — class d
Composes the mock platform; implements `Platform` (seam).
- Imports: `../bridge/contract.ts`, `../bridge/program/world.ts` (externsByName, refusingExterns), `../bridge/seam.ts`, `./app/live.ts`, `./app/rules.ts`, `./app/slots.ts`, `./duties.ts`, `./inbox.ts`, `./installation.ts`, `./me.ts`, `./store.ts`.
- Importers: server.ts, scenario/scenario, me.slow.test, forged.slow.test.
- Exports: `function createPlatform(world: World, installation: Installation): { seam: Platform; people: Directory; rows: Row[]; duties; me: (person: PersonId) => Promise<Me> }`.
- `opens`: `pageOf(view, person)` → `app.pages[name]`; `rules.admits`; props = `startLive(world, slot.load, [viewer], loadExterns)`; returns `{ _type: 'Opening', start: slot.open, props }`.

#### `platform/installation.ts` — 42 (67) — class d
People directory (Member: person, lang, roles), `viewerOf`, `Installation` (people, zone, data externs), the leave installation (Sara `person-sara-7f3` Employees, Ali `a1` Approvers, Hana `h1` Hr; zone `Asia/Tehran`; data `/pkg/data/settings.settings`, `/pkg/data/balances.balances`).
- Imports: `../bridge/contract.ts`, `../bridge/seam.ts` (UnknownPerson).
- Importers: main.tsx, server.ts, platform/{index,inbox,me}, platform/app/rules, scenario/{scenario,visitor}, me.slow.test, forged.slow.test, app.slow.test, second-app.slow.test.
- Exports: `interface Member`, `interface Directory { members; memberOf: (person) => Member }`, `function directoryOf(members: readonly Member[]): Directory`, `const viewerOf: ({ person, lang }: Member) => Viewer`, `interface Installation { people: Directory; zone: string; data: Readonly<Record<string, () => Json>> }`, `const leaveInstallation: Installation`.

#### `platform/store.ts` — 34 (45) — class d (binds contract/store externs, so touches a)
In-memory table store; `findRows` ignores its query.
- Imports: `../bridge/contract.ts` (isoAt, Json), `../bridge/program/world.ts` (types). Importers: platform/index.
- Exports: `function tableStore(world: World): { rows: Row[]; externs: Record<'store.findRows'|'store.insertRow'|'store.updateRow', …> }`.

#### `platform/inbox.ts` — 56 (79) — class d
Where views land: `Here` (chat of the starter) or `Inbox` (audience settled once via `rules.settle`, turn counts per audience JSON).
- Imports: `istalang/json`, `../bridge/contract.ts`, `../bridge/seam.ts` (PlacedView), `./app/rules.ts`, `./installation.ts`.
- Importers: platform/{index,me,duties}.
- Exports: `type Place` (`Here` | `Inbox{to, following, remind}` — no `due`, see §9), `interface Shown { view; placed; place; settled?; reminders: bigint[] }`, `function inboxOf(rules: Rules): { shown: Map; reaches; reachesAt; viewChanged }`, `type Inbox`.

#### `platform/me.ts` — 61 (80) — class d
A person's `Me`: pages their roles admit, Inbox (To do / Following), chat, reminder notices.
- Imports: `../bridge/contract.ts`, `./app/rules.ts`, `./app/slots.ts` (pageView), `./inbox.ts`, `./installation.ts`.
- Importers: platform/{index}, platform/http/{client,server}, platform/web/app.
- Exports: `interface Me { person; pages: (Listed & {name})[]; inbox: (Listed & {following})[]; chat: Listed[]; notices: (Listed & {at: string; kind: 'reminder'})[] }`, `async function me({ app, people, rules, inbox }: Sources, person: PersonId): Promise<Me>`.

#### `platform/duties.ts` — 85 (122) — class d
Reminders and schedules on the clock; `runDue`, `keep` (waits on `world.clock.until`, rearmed on `changed`). Schedule run = `server.start('schedule:<name>:<iso>', run, [iso])`.
- Imports: `../bridge/contract.ts` (isoAt), `../bridge/program/world.ts`, `../bridge/server/index.ts` (Server), `./app/rules.ts`, `./inbox.ts`.
- Importers: platform/index.
- Exports: `function dutiesOf(world: World, rules: Rules, inbox: Inbox): { runDue: (server: Server) => Promise<void>; changed: () => void; keep: (server: Server, stopped?: AbortSignal) => Promise<void> }`.

#### `platform/app/rules.ts` — 36 (58) — class d (runs ista rules live: touches a)
Starts the app's `rules.*` by key, live, all externs refusing; converts Member → roles / `PersonRoles`, bigint ↔ ISO.
- Imports: `../../bridge/contract.ts`, `../../bridge/program/world.ts` (refusingExterns), `../installation.ts`, `./live.ts`.
- Importers: platform/{index,inbox,me,duties}.
- Exports: `interface Rules { admits; settle; reaches; occursAfter; remindAt }`, `function rulesOf(world: World, { people, zone }: Installation): Rules`.

#### `platform/app/live.ts` — 14 (24) — class a
`liveOutcome` that throws on anything but `Returned`.
- Imports: `../../bridge/program/calls.ts`, `../../bridge/program/world.ts`. Importers: platform/index, platform/app/rules.
- Exports: `async function startLive(world: World, key: string, args: readonly unknown[], externs: HostExterns): Promise<unknown>`.

#### `platform/app/slots.ts` — 6 (18) — class d
A page's view key per person, `page:<page>:<person>`, and its inverse.
- Imports: `../../bridge/contract.ts`. Importers: platform/{index,me}, scenario/scenario, http.slow.test, view.slow.test, server.slow.test, forged.slow.test, reopen.slow.test, app.slow.test, second-app.slow.test, server.slow.test (root).
- Exports: `const pageView: (page: string, person: PersonId) => ViewKey`, `function pageOf(view: ViewKey, person: PersonId): string | undefined`.

#### `platform/http/client.ts` — 7 (14) — class c/d
`httpMe(base)` → `GET {base}/people/:p/me`.
- Imports: `../../bridge/contract.ts`, `../../bridge/http/client.ts` (fetched), `../me.ts`. Importers: main.tsx, server.slow.test.
- Exports: `const httpMe: (base: string) => (person: PersonId) => Promise<Me>`.

#### `platform/http/server.ts` — 13 (22) — class c/d
`GET /people/:p/me` handler, reusing the bridge's `handlerOf`/`matched`/`sendJson`.
- Imports: `../../bridge/contract.ts`, `../../bridge/http/server.ts`, `../me.ts`. Importers: server.ts.
- Exports: `const meHandler: (me: (person: PersonId) => Promise<Me>) => RequestHandler`.

#### `platform/components/nodes.ts` — 82 (112) — class e (+ `textOf`: f)
The component format as a TS union; drawing (flat map by path) → nodes and child paths; `textOf` (drawing as a line, used by the scenario/tests only).
- Imports: `istalang/json`, `./variants.ts`.
- Importers: components/{views,nodes.test,views.test}, scenario/visitor, view.slow.test.
- Exports: `type InputNode`, `type Node`, `type Drawing = Readonly<Record<string, Node>>`, `const nodesOf: (drawing: unknown) => ReadonlyMap<string, Node>`, `function childPaths(nodes: ReadonlyMap<string, Node>): ReadonlyMap<string, readonly string[]>`, `const textOf: (drawing: unknown) => string`.

#### `platform/components/variants.ts` — 12 (24) — class e (generic)
Typed table over a `_type`-tagged union.
- Imports: none. Importers: components/{nodes,views,views.test}.
- Exports: `type ByType<U extends Tagged, R, A extends readonly unknown[] = []>`, `const byType: <U, R, A>(table: ByType<U, R, A>, variant: U, ...rest: A) => R`.

#### `platform/components/profiles.ts` — 3 (9) — class e
React context: person id → name. Exports `const Profiles = createContext<(person: PersonId) => string>((person) => person)`.
- Importers: components/views, web/app.

#### `platform/components/views.tsx` — 290 (344) — class e
Node → React element table (`ByType<Node, ReactNode, [ViewProps]>`), `useEcho` typing echo, `DrawingView`.
- Imports: `react`, `react-markdown`, `../../bridge/contract.ts`, `./nodes.ts`, `./profiles.ts`, `./variants.ts`.
- Importers: web/view-pane, views.test.
- Exports: `interface DrawingActions { edit: (path: string, value: Json) => Promise<unknown>; press: (path: string) => void }`, `function DrawingView({ drawing, actions }: { drawing: unknown; actions: DrawingActions | undefined })`.

#### `platform/web/app.tsx` — 177 (206) — class e (+ d: `me` polling)
The page: person picker, nav of `me`, the picked view in a `ViewPane`; one `createTab` per person.
- Imports: `react`, `../../bridge/contract.ts`, `../../bridge/mirror/index.ts` (createTab), `../../bridge/program/world.ts`, `../../bridge/wire.ts` (Transport), `../components/profiles.ts`, `../me.ts`, `./failure.ts`, `./view-pane.tsx`.
- Importers: main.tsx, app.slow.test.
- Exports: `interface AppProps { world: World; transport: Transport; me: (person: PersonId) => Promise<Me>; people: readonly Person[] }`, `function App({ world, transport, me, people }: AppProps)`.

#### `platform/web/view-pane.tsx` — 86 (112) — class e
Opens a view in the tab, subscribes with `useSyncExternalStore`, wires `DrawingView` actions to `opened.input(Event)`.
- Imports: `react`, `../../bridge/contract.ts`, `../../bridge/mirror/index.ts` (Tab), `../../bridge/mirror/view.ts` (OpenedView), `../components/views.tsx`, `./failure.ts`.
- Importers: web/app.
- Exports: `interface ViewPaneProps { tab: Tab; view: ViewKey; title: string; onChanged: () => void }`, `function ViewPane(props: ViewPaneProps)`.

#### `platform/web/failure.ts` — 2 (5) — class e
`export const failure = (error: unknown): string`. Importers: web/{app,view-pane}.

#### `platform/web/app.css` — 12 lines (CSS, not counted above): Tailwind import scanning the example's folder.

### Top level

#### `main.tsx` — 32 (41) — class e/c (composition root, browser)
Builds the browser `World` (`pageBuild`, `realTime`, `idCounter()`, 32 random bytes), renders `<App me={httpMe(API)} people={leaveInstallation.people.members.map(m => m.person)} transport={httpTransport(API)} world={world} />` with `API = '/hosted-app/api'`.
- Imports: `istalang/clock`, `react`, `react-dom/client`, bridge/http/client, bridge/program/{page,world}, platform/http/client, platform/installation, platform/web/app, `./platform/web/app.css`. Importer: `index.html`.

#### `server.ts` — 40 (55) — class c (composition root, Node)
`startBackend(): Connect.NextHandleFunction`: loads the build once, world on `realTime`, `createPlatform`, `createServer`, `platform.duties.keep(server)` for the process's life, chains `httpHandler(server)` then `meHandler(platform.me)`.
- Imports: `node:process`, `node:util`, `istalang/clock`, `vite` (Connect type), bridge/http/server, bridge/program/{node,world}, bridge/server/index, platform/http/server, platform/index, platform/installation. Importer: examples/vite.config.ts (by convention, dynamic import), server.slow.test.
- Exports: `function startBackend(): Connect.NextHandleFunction`.

#### `prepare.ts` — 4 (11) — class a
`buildApp(join(import.meta.dirname, 'leave'), argv[2] ?? buildFolder)`. Run by `npm run hosted-app:prepare`.

### scenario/ (all class f)

#### `scenario/scenario.ts` — 212 (277)
The leave scenario: Sara/Ali/Hana steps, logging posts/bytes/calls; settings (`inProcess`, `inProcessWith`), `scenarioWorld` (ManualClock, idCounter, zero seed), `actionRun`.
- Imports: `istalang/clock`, `istalang/json`, bridge/{contract,program/world,server/index,wire}, platform/app/slots, platform/index, platform/installation, `./counting.ts`, `./visitor.ts`.
- Importers: run.ts, leave.test-kit, scenario.slow.test, reopen.slow.test, http.slow.test, view.slow.test, server.slow.test, forged.slow.test, duties.slow.test, me.slow.test, app.slow.test, second-app.slow.test.
- Exports: `function actionRun(build: Build, name: string): string`, `const scenarioWorld: (build: Build) => World`, `interface Setting { world; platform; server; transport; failures }`, `function inProcessWith(world: World, installation: Installation): Setting`, `const inProcess: (world: World) => Setting`, `async function scenario(on: Setting, log: (...parts: readonly unknown[]) => void)`.

#### `scenario/counting.ts` — 42 (54)
A `Transport` wrapper counting posts, bytes (as `encodeJson` length) and calls with outcomes.
- Imports: `istalang/json`, bridge/{contract,wire}. Importers: scenario/scenario, forged.slow.test, app.slow.test.
- Exports: `interface Traffic`, `interface Called`, `function counting(inner: Transport): { transport; traffic; called }`.

#### `scenario/visitor.ts` — 66 (90)
A headless person at a tab: finds nodes by label, `edit`/`press` as `Input.Event`, `until` a drawing's text matches (5 s).
- Imports: `istalang/json`, bridge/{contract,mirror/index,mirror/view,program/world,wire}, platform/components/nodes, platform/installation.
- Importers: scenario/{scenario,leave.test-kit}, http.slow.test, server.slow.test, forged.slow.test, duties.slow.test, reopen.slow.test, app.slow.test, second-app.slow.test.
- Exports: `const shown: (value: unknown) => string`, `type Visitor`, `function visitorOf(world: World, transport: Transport, member: Member)`.

#### `scenario/run.ts` — 7 (14)
`npm run hosted-app:scenario`: `scenario(inProcess(scenarioWorld(await loadBuild(buildFolder))), stdout)`.

#### `scenario/leave.test-kit.ts` — 15 (23)
`sara`, `ali`, `hana` ids; `requestLeave(setting)` (Sara starts `requestLeave`, fills the chat form, sends).

### Tests (class f) — see §7 for what each asserts
`bridge/sync/document.test.ts` 49, `bridge/http/http.slow.test.ts` 82, `bridge/mirror/view.slow.test.ts` 158,
`bridge/server/server.slow.test.ts` 81, `bridge/server/forged.slow.test.ts` 231, `platform/duties.slow.test.ts` 167,
`platform/me.slow.test.ts` 102, `platform/components/nodes.test.ts` 44, `platform/components/views.test.tsx` 100,
`platform/web/app.slow.test.tsx` 176, `scenario/scenario.slow.test.ts` 64, `scenario/reopen.slow.test.ts` 31,
`second-app.slow.test.ts` 34, `server.slow.test.ts` 49.

---

## 2. Responsibilities by class

Line figures are whole-file code lines; mixed files are split by function where noted (approximate, by reading).

### (a) Intrinsic to running ista code — ~290 lines
| What | Where |
|---|---|
| Building: two `ista build`s (whole; wiring `--const app`) | `program/node.ts` `buildApp` (prepare.ts) |
| Loading the build: Node `import()` + `readFileSync` of interfaces; page `import.meta.glob` | `program/node.ts` `loadBuild`, `program/page.ts` |
| Reading the interface: extern keys of `whole.json`, `/pkg/app.app` of `wiring.json` | `program/world.ts` `buildOf` |
| Deploying: `createRuntime({natives: stdNatives, store, clock, seed}).deploy(live.compiled)` | `program/world.ts` `deploy` (server: `server/index.ts` over `memoryStore()`; tab: `mirror/index.ts` over `memoryStore()`) |
| Binding externs by key / refusing the rest | `program/world.ts` `externsByName`, `refusingExterns`; `server/running.ts` `serverExterns`, `placeExterns` |
| Activating an instance (call by start key, create, spawned, answers → Outcome) | `program/calls.ts` `callIn`, `server/running.ts` `activate` |
| Live starts (query, page load, rule) | `program/calls.ts` `liveOutcome`, `platform/app/live.ts` `startLive` |
| One activation at a time | `serially.ts` |
| Clock / id / seed world | `program/world.ts` `World`, `idCounter`; compositions in main.tsx, server.ts, scenario.ts |
| Encoding values: `istalang/json` `encodeJson`/`decodeJson` at every boundary; snapshot read/write via store | `program/calls.ts`, `mirror/index.ts` (`store.readSnapshot` / `writeSnapshots`), `server/index.ts` |
| The door call itself (`app.views.door(input)` in an instance) | `mirror/index.ts` `door`; `server/calls.ts` `deliver` (server-side door with `Delivered`) |
| Spawning a person's instance (`app.views.open(view, viewer)` in the placing ctx) | `server/index.ts` `spawned` |

### (b) Snapshot-sync / door / calls protocol — ~520 lines
- `sync/document.ts` (25), `mirror/view.ts` (209), `wire.ts` (46), `server/posted.ts` (16): wholly sync.
- `mirror/index.ts`: `sharedByView` (one OpenedView per key, refcounted), snapshot/restore/post/listen Link (~50 of 81).
- `server/index.ts`: docs per (view, person), `post` with `accepted`, `listen`, push queue flush, `NotOpened` (~85 of 141).
- `server/running.ts`: `Doc`, `listeners`, `queued`, `Props` push on `places.update` (~20 of 92).
- `server/calls.ts` (56): `Call.Start` slot lookup + `admits` gate, `Call.Deliver` + `reaches` gate, error → `Panicked`.
- `seam.ts` (34): `reaches`/`opens`/`viewChanged` exist because the bridge decides who may open which document.
- Contract side: `Input.Answer`, `Call`, `Outcome`, `Output.calls` in `contract.ts`.

### (c) HTTP transport and sessions — 223 lines
`bridge/http/client.ts` 66, `bridge/http/server.ts` 97, `server.ts` 40, `platform/http/client.ts` 7, `platform/http/server.ts` 13.
"Sessions": none. The person rides in the URL path (`/people/:person/...`), unauthenticated; any client may claim any person. Not found: cookies, tokens, auth.

### (d) Platform mock — ~400 lines
`platform/index.ts` 51 (seam impl), `installation.ts` 42 (people, roles, zone, data externs), `inbox.ts` 56 (Here/Inbox, settle, turns), `me.ts` 61 (pages/inbox/chat/notices), `duties.ts` 85 (reminders, schedules), `app/rules.ts` 36 (ista rules run live), `app/slots.ts` 6 (page keys), `store.ts` 34 (table store externs). Plus `useMe` polling in `web/app.tsx`.

### (e) React UI — 684 lines
`components/views.tsx` 290, `components/nodes.ts` 82, `components/variants.ts` 12, `components/profiles.ts` 3, `web/app.tsx` 177, `web/view-pane.tsx` 86, `web/failure.ts` 2, `main.tsx` 32.

### (f) Test scaffolding — 1,786 lines
All `*.test.*`, `*.test-kit.ts`, `scenario/*` (scenario.ts 212 + counting 42 + visitor 66 + run 7 are non-test-suffixed but exist only for the scenario/tests). Also `nodes.ts` `textOf` (scenario/tests only).

---

## 3. The build: produced and loaded

**Command.** `examples/package.json`: `"hosted-app:prepare": "node hosted-app/prepare.ts"`, which calls
`buildApp(<hosted-app>/leave, argv[2] ?? buildFolder)`. `buildFolder = examples/hosted-app/build/` (gitignored:
`.gitignore` = `build/`). `examples/prepare.ts` runs every `<folder>:prepare` before `dev` and `build`
(`examples.ts` `runPreparations`).

`buildApp` (program/node.ts) runs, with `cwd` = the app package, the `ista` on PATH (npm's `node_modules/.bin/ista` → `dist/cli/main.js`):
```
ista build app.ista --out <out>/whole.js  --interface <out>/whole.json
ista build app.ista --out <out>/wiring.js --interface <out>/wiring.json --const app
```
Banner reason: "A build naming constants keeps only their functions as starts, so one build can't be both."
Measured (leave app, this worktree, built into scratchpad with the main checkout's dist): whole has 33 starts,
wiring 19; `whole.json` `body.constants` is empty, `wiring.json` holds `/pkg/app.app`. `wiring.js` (1.3 MB) is
produced but **never loaded** — only `wiring.json` is read (page.ts globs only `whole.js`; node.ts imports only `whole.js`).

**Artifacts:** `build/whole.js` (ES module: `import { program } from "istalang/live"; export default program({…run tables…}, code)`), `build/whole.json`, `build/wiring.js` (unused), `build/wiring.json`.

**Interface file as read** (`program/world.ts`):
```ts
interface InterfaceFile {
  readonly body: {
    readonly externs: readonly { readonly key: string }[];
    readonly constants?: Readonly<Record<string, { readonly value: unknown }>>;
  };
}
// buildOf: app = wiring.body.constants['/pkg/app.app'].value as AppSlots; externs = whole.body.externs.map(k => k.key)
```
The real interface also has `format`, `version`, `body.{packages, program, starts, types}` — unread.

**`const app` value** (from `leave/app.ista`, read as `AppSlots`): every function is a start key string, e.g.
- `pages.leave.open` = `/lib/appkit/pages.openPage</pkg/live/pages/pageHome.PageHomeProps>(/lib/contract/people.Viewer, /pkg/live/pages/pageHome.PageHomeProps)`, `pages.leave.load` = `/pkg/live/pages/pageHome.PageHomeProps.load(/lib/contract/people.Viewer)`
- `actions.requestLeave.run` = `/pkg/ista/actions.requestLeave(/lib/contract/people.Viewer, /pkg/ista/actions.Nothing)`; also `daysLeft`, `setDaysLeft`, `sendRequest` (`/pkg/ista/process.run(...)`), `resetDaysLeft` (`/pkg/ista/actions.reset(... String)`)
- `queries.findBalances.run` = `/pkg/data/balances.findBalances(/lib/contract/people.Viewer, String)`
- `schedules.yearlyReset` = `{ when: {_type:'Yearly', month:{_type:'Mar'}, day:21, at:{hour:0,minute:0}}, run: '/pkg/ista/schedules/yearlyReset.yearlyReset(/std/time.Time)' }`
- `rules.{admits, settle, reaches, occursAfter, remindAt}` → `/lib/appkit/app.*`, `/lib/appkit/inbox.*`
- `views.open` = `/lib/appkit/views.open(String, /lib/contract/people.Viewer)`, `views.door` = `/lib/appkit/views.door(/lib/contract/views.Input)`
- Also present but not in `AppSlots`: `title`, `summary`, `roles` (`/pkg/models/Role.roleInfo(...)`), per-action `title`/`description`.

**Node side** (`server.ts`, `scenario/run.ts`, tests): `loadBuild(folder)` → `import(pathToFileURL(folder/whole.js))`
(`istalang/live` resolves through the examples workspace link) + `JSON.parse(readFileSync(whole.json|wiring.json))` → `buildOf`.
Tests build their own into `build/test-XXXX/` via `npm run hosted-app:prepare -- <folder>` (node.test-kit.ts), once per worker; stub app via `buildApp(stubapp, folder)`.

**Browser side** (`program/page.ts`): `import.meta.glob('../../build/whole.js', {eager, import:'default'})` and
`import.meta.glob('../../build/*.json', …)`; missing → throws "run `npm run hosted-app:prepare`". Vite bundles
the program into the page (the browser never fetches it). Shims (`examples/vite.config.ts` `browserConfig`):
alias `buffer`→`buffer/`, `util`→`util/`, `define process.env.NODE_DEBUG=false`. The page imports
`istalang/runtime` too (`deploy`), not just `istalang/live` (wishlist: "importing `istalang/runtime` ships codegen's emitter to the browser too").

**Start keys used at run time:** `app.views.open`, `app.views.door`, `app.pages[*].open|load`,
`app.actions[*].run`, `app.queries[*].run`, `app.schedules[*].run`, `app.rules.*`. Nothing else is started.

**Context/instance names minted by TS:** call ids `c<N>` (callIn), action contexts `call-<N>` (server/calls.ts),
schedule contexts `schedule:<name>:<iso>` (duties.ts), page contexts = view keys `page:<page>:<person>` (slots.ts).
View instances are named by the runtime (`spawned`).

---

## 4. Externs bound

Extern keys of the leave build's whole program (measured):
```
/pkg/data/balances.balances
/lib/contract/places.dispose(/lib/contract/places.Placed)
/lib/contract/places.place(String, /lib/contract/places.Place<R>, String, /std/json.Json)
/lib/contract/places.update(String, String, /std/json.Json)
/pkg/data/settings.settings
/lib/contract/store.findRows(/lib/contract/store.Query<R>, Int)
/lib/contract/store.insertRow(String, String, R)
/lib/contract/store.updateRow(String, /lib/contract/store.Patch<R>)
```
Names in TS are matched by `externsByName`: `places.place` → `/lib/contract/places.place(`; a `/…` name matches whole.

| Extern | TS | Where bound | What it does |
|---|---|---|---|
| `places.place(key, at, title, props)` | `server/running.ts` `placeExterns` | server contexts only | records `PlacedView{ctx: by.instance, at: clock.now(), place, title, props, released:false, starter?}` in `state.placed`, marks changed; returns `{ key }` (the `Placed` handle) |
| `places.update(key, title, props)` | same | server contexts | updates the record, marks changed, queues a `Props` push to every listener of `key` |
| `places.dispose(placed)` | same | server contexts | marks `released: true`, changed |
| `store.findRows(query, limit)` | `platform/store.ts` | server contexts, queries, page loads | every row (query ignored), `created`/`updated` = now as ISO |
| `store.insertRow(op, table, row)` | same | same | pushes `{id: 'row<N>', data}` |
| `store.updateRow(op, patch)` | same | same | sets each `changes[].field` on the row by id; returns found |
| `/pkg/data/settings.settings` | `platform/installation.ts` `leaveInstallation.data` | same | `() => ({ yearlyDays: 26n, remindAfter: 'P2D' })` |
| `/pkg/data/balances.balances` | same | same | `() => ({ key: 'balances' })` (table handle) |

Extern sets per run kind (all built by spreading `refusingExterns` first):
- **Server contexts** (`serverExterns`): refusing + `platform.externs` (store + data) + place externs.
- **Query** (`server/calls.ts`): refusing + `platform.externs` (no places).
- **Page load** (`platform/index.ts` `loadExterns`): refusing + `platform.externs`.
- **Rules** (`platform/app/rules.ts`): all refusing.
- **Tab** (`mirror/index.ts`): all refusing ("an instance reaches the server only through its calls").

The runtime passes a `Caller` (`{ instance }`) as the extern's last argument; only `places.place` reads it.

---

## 5. The React renderer and its seam

**Format** (`contract/components.ista`): `type Drawing = Map<String, Node>`; nodes by path (`''` root, `/0/2`);
children = paths one segment below, index order. Variants: `TextField(label,value,errors,lines)`,
`DateField(label,value,errors)`, `NumberField(label,value,errors,min?,max?)`, `Toggle(label,value,errors)`,
`Button(label,tone,checks)`, `Badge(label,tone)`, `Stat(label,value)`, `PersonName(id)`, `Heading(text)`,
`Text(markdown)`, `Card(title)`, `Section(title?)`, `Table(columns)`, `TableRow`, `Row`, `Column`, `Fragment`, `Closed`.
`Tone { Neutral, Info, Success, Warning, Danger }`.

**TS union** (`platform/components/nodes.ts`): `type Node` mirrors it (tags `_type`); `nodesOf(drawing)` →
`Map<path, Node>`; `childPaths` sorts paths with `localeCompare(…, {numeric: true})` and groups by parent
(`path.slice(0, lastIndexOf('/'))`).

**Typed table** (`platform/components/views.tsx`):
```ts
const views: ByType<Node, ReactNode, [ViewProps]> = { TextField: …, DateField: …, NumberField: …, Toggle: …,
  Button: …, Badge: …, PersonName: …, Stat: …, Heading: …, Text: …, Card: …, Section: …, Table: …,
  TableRow: …, Row: …, Column: …, Fragment: …, Closed: … };
// ViewProps = { path: string; children: readonly { path; element }[]; actions: DrawingActions | undefined }
function NodeView({ drawn, path }) { … return byType(views, node, { path, children: below, actions: drawn.actions }); }
```
Inputs: `TypedField` + `useEcho` (shows typed text while any handed-on edit is unsettled; `NumberField` hands
only `/^-?\d+$/` as `Number`); `Toggle` → `edit(path, checked)`; `Button` → `press(path)`; disabled when
`actions === undefined`. `PersonName` → `useContext(Profiles)(id)`. `Text` → `react-markdown`.

**The seam the renderer needs — exactly a drawing and a way to send an input:**
```ts
// platform/components/views.tsx
export interface DrawingActions {
  /** Settles once the edit is done with (its view's post answered). */
  readonly edit: (path: string, value: Json) => Promise<unknown>;
  readonly press: (path: string) => void;
}
export function DrawingView({ drawing, actions }: { readonly drawing: unknown; readonly actions: DrawingActions | undefined })
```
Wired in `platform/web/view-pane.tsx` `OpenView`:
```ts
const version = useSyncExternalStore(opened.subscribe, opened.version);
const run = (node: string, value: Json) =>
  opened.input({ _type: 'Event', node, value }).then(
    (refused) => report(refused ?? undefined),
    (error: unknown) => report(failure(error)),
  );
return <DrawingView actions={{ edit: run, press: (path) => run(path, null) }} drawing={opened.drawing()} />;
```
So from the host it uses: `OpenedView.drawing(): Json`, `.subscribe`, `.version` (change notification), and
`.input(Input.Event) → Promise<string | null>` (refusal text). A press is `Event(node, null)`. Plus the
`Profiles` context (id → name) from the page.

---

## 6. What the platform asks of the bridge: `seam.ts`, `wire.ts`, `contract.ts` in full (exported types)

### `bridge/seam.ts`
```ts
/** A view the app placed, as its externs last said. */
export interface PlacedView {
  /** The context that placed it: where a person's instance begins, and its deliveries go. */
  readonly ctx: string;
  /** When it was placed, in milliseconds since the epoch. */
  readonly at: bigint;
  /** Where (contract/places.ista `Place`), which only the platform reads. */
  readonly place: Json;
  readonly title: string;
  /** Its latest props, which the bridge feeds every instance of it and never reads. */
  readonly props: Json;
  /** Whether the app released it: off every listing, delivering to nothing. */
  readonly released: boolean;
  /** Who started the call whose context placed it; none for a context no person started. */
  readonly starter?: PersonId;
}

/** A page the platform opens itself: `start`, given these props, shows its view in its context. */
interface Opening {
  readonly _type: 'Opening';
  readonly start: string;
  readonly props: Json;
}

export interface Platform {
  /** The person an entry runs for; `UnknownPerson` if the platform knows none. */
  readonly viewer: (person: PersonId) => Viewer;
  /**
   * Opens a page for `person`: how, with its props as they are now, or why not; none for a key that
   * names no page, a view the app placed.
   */
  readonly opens: (view: ViewKey, person: PersonId) => Promise<Opening | Refused | undefined>;
  /** Whether the view the app placed at `view` is `person`'s to open. */
  readonly reaches: (view: ViewKey, person: PersonId) => Promise<boolean>;
  /** Whether a slot's `who` admits `person`. */
  readonly admits: (who: Who, person: PersonId) => Promise<boolean>;
  readonly viewChanged: (view: ViewKey, placed: PlacedView) => Promise<void>;
  /** The externs the platform binds: its data and its stores, by key. */
  readonly externs: HostExterns;
}

/** A refusal, as a reply or a call's outcome carries it. */
export const refused = (why: string) => ({ _type: 'Refused', why }) as const satisfies Refused;

export class UnknownPerson extends Error {
  readonly person: PersonId;
  constructor(person: PersonId) { … }
}
```

### `bridge/wire.ts`
```ts
export interface ViewDocument {
  readonly snapshot: Json;
  readonly drawing: Json;
}

export interface Opened {
  readonly _type: 'Opened';
  readonly version: number;
  /** The instance the snapshot is of, which a tab restores and calls by that name. */
  readonly instance: string;
  readonly document: ViewDocument;
  /** The view's latest props, which a tab feeds on opening. */
  readonly props: Json;
}

export interface Refused {
  readonly _type: 'Refused';
  readonly why: string;
}

export interface Posted {
  readonly base: number;
  readonly patch: Patch;
  readonly calls: readonly Call[];
}

export type PostReply =
  | {
      readonly _type: 'Accepted';
      readonly version: number;
      readonly results: readonly { readonly id: string; readonly outcome: Outcome }[];
    }
  | { readonly _type: 'Stale'; readonly version: number; readonly document: ViewDocument };

export type Push =
  | {
      readonly _type: 'Patch';
      readonly base: number;
      readonly version: number;
      readonly patch: Patch;
    }
  | { readonly _type: 'Props'; readonly props: Json };

export interface Transport {
  readonly open: (person: PersonId, view: ViewKey) => Promise<Opened | Refused>;
  readonly post: (person: PersonId, view: ViewKey, posted: Posted) => Promise<PostReply>;
  /**
   * Hands `onPush` each push to the person's document of `view` until the returned function is
   * called. A push its post caused is handled before the post settles.
   */
  readonly listen: (
    person: PersonId,
    view: ViewKey,
    onPush: (push: Push) => void | Promise<void>,
  ) => () => void;
}
```

### `bridge/contract.ts`
```ts
export type Json =
  | null | boolean | number | bigint | string
  | readonly Json[]
  | { readonly [key: string]: Json };

export type PersonId = string;

/** A time in milliseconds since the epoch as a `Time` (std/time) crosses as JSON: ISO 8601 text. */
export const isoAt = (at: bigint): string => new Date(Number(at)).toISOString();

/** contract/people.ista `Person`. */
export interface Person { readonly id: PersonId; readonly name: string; }

/** contract/people.ista `Viewer`: the person an entry runs for. */
export interface Viewer { readonly person: Person; readonly lang: string; }

/** The key the app gave a placed view (contract/places.ista), or the platform a page's view. */
export type ViewKey = string;

/** contract/views.ista `Outcome`: how far a call got when its first activation ended. */
export type Outcome =
  | { readonly _type: 'Returned'; readonly value: Json }
  | { readonly _type: 'Running' }
  | { readonly _type: 'Refused'; readonly why: string }
  | { readonly _type: 'Panicked' };

/** contract/views.ista `Input`: what the host hands an instance's door. */
export type Input =
  | { readonly _type: 'Event'; readonly node: string; readonly value: Json }
  | { readonly _type: 'Props'; readonly props: Json }
  | { readonly _type: 'Answer'; readonly id: string; readonly outcome: Outcome }
  | { readonly _type: 'Delivered'; readonly view: ViewKey; readonly by: Person; readonly value: Json };

/** contract/views.ista `Call`: what an instance asks of the server. */
export type Call =
  | { readonly _type: 'Start'; readonly id: string; readonly run: string; readonly arg: Json }
  | { readonly _type: 'Deliver'; readonly id: string; readonly view: ViewKey; readonly value: Json };

/** contract/views.ista `Output`: what a door call gives back. */
export interface Output {
  /** A view's whole drawing; none (null) from an instance that draws nothing. */
  readonly drawing: Json | null;
  readonly calls: readonly Call[];
  readonly refused: string | null;
}

/** A start key: a top-level function a host starts or activates by it. */
type StartKey = string;

/** contract/app.ista `Who<R>`, its roles as the app's role enum encodes them. */
export type Who =
  | { readonly _type: 'Everyone' }
  | { readonly _type: 'Roles'; readonly roles: Json };

/** A slot a person may start, if its `who` admits them. */
interface Gated { readonly who: Who; readonly run: StartKey; }

/** contract/app.ista `App`, as the build's interface writes the `app` constant. */
export interface AppSlots {
  readonly pages: Readonly<Record<string, {
    readonly title: string; readonly who: Who; readonly open: StartKey; readonly load: StartKey;
  }>>;
  readonly actions: Readonly<Record<string, Gated>>;
  readonly queries: Readonly<Record<string, Gated>>;
  readonly schedules: Readonly<Record<string, { readonly when: Json; readonly run: StartKey }>>;
  readonly rules: {
    readonly admits: StartKey; readonly settle: StartKey; readonly reaches: StartKey;
    readonly occursAfter: StartKey; readonly remindAt: StartKey;
  };
  readonly views: { readonly open: StartKey; readonly door: StartKey };
}
```

**What the platform uses of the bridge** (imports from `platform/` into `bridge/`):
`contract.ts` (types, `isoAt`), `seam.ts` (`Platform`, `PlacedView`, `refused`, `UnknownPerson`),
`program/world.ts` (`World`, `HostExterns`, `externsByName`, `refusingExterns`), `program/calls.ts` (`liveOutcome`),
`server/index.ts` (`Server` — duties call `server.start`), `mirror/index.ts` (`createTab`, `Tab`),
`mirror/view.ts` (`OpenedView`), `wire.ts` (`Transport`), `http/client.ts` (`fetched`),
`http/server.ts` (`handlerOf`, `matched`, `sendJson`, `OK`, `Call`).

---

## 7. Tests

Tiers (vitest.config.ts): **quick** = `examples/**/*.test.{ts,tsx}` minus `*.{sweep,slow}.test.*`; **slow** =
`*.slow.test.*` (its globalSetup `scripts/build-before-tests.ts` builds `dist/` first). Every slow test here
builds the leave app first via `node.test-kit.ts` (`npm run hosted-app:prepare -- build/test-XXXX`).

| File | Tier | Asserts |
|---|---|---|
| `bridge/sync/document.test.ts` | quick | fast-check: diff/applied round-trips any JSON (bigints >2^53) through text; `accepted` only on its base version; a non-applying or `__proto__` patch gives none |
| `platform/components/nodes.test.ts` | quick | `textOf` path order (numeric indices), input line with errors, `(closed)`; `childPaths` tree |
| `platform/components/views.test.tsx` | quick (happy-dom) | tree drawn from root in index order; NumberField hands only whole numbers; press hands path; `ByType` missing variant fails to compile (`@ts-expect-error`); `useEcho` holds typed text until edits settle |
| `bridge/http/http.slow.test.ts` | slow | 404 unknown person (view + pushes); 200 `Refused` for a page not theirs; 400 non-JSON post; 409 listen before open; push reaches a view over HTTP even with a 200 ms-late stream; Opened v1 then `text/event-stream` |
| `bridge/mirror/view.slow.test.ts` | slow | keystrokes drawn at once over 1 s latency, fewer posts than keystrokes, text never goes back, server ends with all; a slow tab catches up with another tab's post; one view opened twice in a tab = one open, listening until last close; a failed post tells its caller, next input resyncs, calls not resent |
| `bridge/server/server.slow.test.ts` | slow | stale second tab adopts the server document, its press runs nothing; post's calls run only what the posting person may (Refused × 4); `Answer` outcomes Refused/Panicked/Running map to refusal text/`It failed`/null |
| `bridge/server/forged.slow.test.ts` | slow | 9 malformed posts leave document & server unchanged; replayed post on taken version is `Stale`, runs nothing; can't post to another's/unopened document (`NotOpened`); Deliver naming an instance or nowhere refused; two tabs: one post per edit, the other draws without posting; racing edits converge; server externs = contract's + installation data only; Deliver of a non-response value refused, view still usable; a call that doesn't fit is `Refused` alone; a host throw is `Panicked`, reported once, document still moves |
| `platform/duties.slow.test.ts` | slow | reminders after 2 days then daily, none early, jumped clock raises each; stop when answered; yearly reset runs once at Nowruz Tehran; `keep` waits for earliest duty and re-arms on place/close |
| `platform/me.slow.test.ts` | slow | pages per roles; chat/inbox per person after `requestLeave`; open of a non-reaching view refused; `TurnsIn` round-robin per audience; listen before open `NotOpened`; unknown person `UnknownPerson` |
| `platform/web/app.slow.test.tsx` | slow (happy-dom) | nav lists `me`; an edit drawn and posted once; `PersonName` drawn by profile; query call on post and its answer post (2 posts); Inbox entry from elsewhere appears within the 5 s poll; refused press message then send; followed view closes on push; approval view drawn closed after Approve |
| `scenario/scenario.slow.test.ts` | slow | the whole scenario's transcript (26 lines, posts counted, bytes stripped), in-process and over HTTP alike; total `{"posts":38}` |
| `scenario/reopen.slow.test.ts` | slow | a page reopened after data changed shows new data (queries asked again on open) |
| `second-app.slow.test.ts` | slow | stub app on stubkit: page opens, `Add` counts, action places a view in chat, counter works |
| `server.slow.test.ts` | slow | real `startBackend()` over a fresh `prepare(buildFolder)`: `me` lists pages, 404 unknown; 200 Refused for a foreign page; other paths go to `next` |

Also outside the folder: `examples/build.slow.test.ts` (copies the package to tmp, runs every preparation,
`vite build`s every page, expects pages `['FormBuilder', 'hosted-app']`), `examples/hosting.slow.test.ts`
(fixture: discovery, prepare, dev server + preview mount `/<folder>/api`), `test/examples.slow.test.ts`
(`ista check` / `ista test` in each `package.ista` of every example: hosted-app's contract, appkit, leave, stubkit, stubapp).

**Browser e2e:** not found. No Playwright/Puppeteer/Chromium anywhere (`package.json`, `examples/package.json`,
vitest config). The "browser" story is `app.slow.test.tsx` under **happy-dom** with the in-process server
(not HTTP), other people played by headless `visitorOf` tabs; bundling for the browser is covered only by
`examples/build.slow.test.ts` (it builds; it doesn't run the page) and depcruise's
`example-page-reaches-node` rule (`main.tsx` reaches no Node built-in).

Other scripts: `npm run hosted-app:scenario` (prepare + `scenario/run.ts`, prints transcript with bytes),
`hosted-app:check` (`ista check` in contract, appkit, leave), `hosted-app:test` (`ista test` in appkit).

---

## 8. The page

`index.html` loads `./main.tsx` into `#root`; served at `/hosted-app/` by the examples' Vite (`npm run dev` / `npm run examples`), backend at `/hosted-app/api/` (`server.ts` `startBackend`, mounted by `vite.config.ts` `examplesPlugin`).

- **Pick a person:** header `<select aria-label="Person">` over `people` (= the installation directory's
  persons, bundled into the page from `leaveInstallation`, not fetched). Default `people[0]` (Sara). Switching
  sets `person`, clears `picked`, and `useMemo` makes a **new tab** (`createTab(world, transport, person, onFailed)`):
  one runtime + memory store per person.
- **See pages/actions/inbox:** `useMe` fetches `GET /hosted-app/api/people/:person/me` on mount, every
  `ME_REFRESH_MS = 5000`, and after every change of the open view (`onChanged`). `Nav` renders `ViewList`s:
  *Pages* (`me.pages`), *To do* (`me.inbox` not following), *Following*, *Chat* (`me.chat`), *Notices*
  (reminders, `detail: "reminder, <iso>"`). **Actions are not listed** — no UI starts an action; the only path
  to `requestLeave` etc. is a view's `Call.Start` (or `Server.call`, used only by tests/scenario).
- **Open a view:** clicking a list button sets `picked`; default shown = `picked ?? me.pages[0]`.
  `<ViewPane key={person+view} tab view title onChanged={refresh}>` → `tab.open(view)`:
  `transport.open` (GET) → restore snapshot into the tab store → listen (SSE) → feed `Props` → drawing.
  States: "Opening <title>…", `Refused.why` in red, or the `DrawingView`; input refusal / failure shown under it
  (`role="alert"`). A post failure from the tab (`onFailed`) shows as the page's alert (`lost`).
- `Profiles.Provider` maps ids → names from the same `people` list.

---

## 9. Byproduct: duplication, double standards, dead code

**Duplication**
1. World construction twice: `server.ts` `backend()` and `main.tsx` build `{ build, clock: realTime, nextId: idCounter(), seed: crypto.getRandomValues(new Uint8Array(SEED_BYTES)) }` identically; `SEED_BYTES = 32` is declared three times (main.tsx:18, server.ts:23, scenario/scenario.ts:31).
2. Extern sets assembled by hand five ways, each `{ ...refusingExterns(build, who), ... }`: `server/running.ts` `serverExterns`, `server/calls.ts` (query), `platform/index.ts` `loadExterns`, `platform/app/rules.ts`, `mirror/index.ts`.
3. Two runtime-end → `Outcome` mappers: `program/calls.ts` `liveOutcome` (`finished`/`Refusal`) and `outcomeOf` (`returned`/undefined); plus `platform/app/live.ts` `startLive` re-wrapping `liveOutcome` to throw, and `mirror/index.ts` `door` doing the same inline (`throw new Error(\`A view's door ended …\`)`).
4. Action-key lookup three ways: `scenario.ts` `actionRun`, `server.slow.test.ts` `slot(name)`, `forged.slow.test.ts` `run(name)` / `.find(({run}) => run.endsWith('.reset'))`; plus `server/calls.ts` `startSlot` searching `Object.values(app.actions|queries).find(each => each.run === run)`.
5. "View placed with title starting X": `scenario.ts` `placedView` and `app.slow.test.tsx` `placed()` — same body.
6. Person ids: `leave.test-kit.ts` exports `sara/ali/hana` strings, but `scenario.ts:74-76` and `app.slow.test.tsx:25-27` re-spell `'person-sara-7f3'`, `'a1'`, `'h1'`.
7. `Refused` shape declared twice: `wire.ts` `Refused` and `contract.ts` `Outcome`'s `Refused` member; `view-pane.tsx` `Showing` declares a third `{_type:'Refused'; why}`.
8. HTTP server bootstrap duplicated across `served.test-kit.ts` and `server.slow.test.ts` (listen on 0, closeAllConnections, 404/500 fallback).

**Double standards**
9. `Call` names two things: `contract.ts` `Call` (Start/Deliver) and `http/server.ts` `export interface Call { request; response }` (re-used by `platform/http/server.ts`).
10. Time crossing: `isoAt` (bigint → ISO) lives in `bridge/contract.ts` but no bridge module uses it (users: platform/{store,duties,me}, platform/app/rules); its inverse `timeOf` lives in `platform/app/rules.ts`.
11. `Place` TS type (`platform/inbox.ts`) omits `due` that `contract/places.ista` `Inbox(to, following, due, remind)` has (me.slow.test passes `due: null`); `AppSlots` omits `title`, `summary`, `roles` and per-slot titles/descriptions present in the `app` constant.
12. Four context/key naming schemes minted in TS: `c<N>` (call ids), `call-<N>` (action contexts), `schedule:<name>:<iso>`, `page:<page>:<person>`; `pageOf` splits on `:`, so a person id with `:` misparses.
13. Person-existence checks by side effect: `server/index.ts` `post` and `listen` call `core.platform.viewer(person)` only for its `UnknownPerson` throw.
14. The server can't fail softly the same way everywhere: `runCall` absorbs host throws into `Panicked` + `failed(...)`, while `open`'s page `opens`/`startLive` throws propagate to HTTP `next(error)`.
15. Two HTTP API roots: the bridge's `/people/:p/views/:v[/pushes]` and the platform's `/people/:p/me`, chained in `server.ts`, sharing helpers exported from the bridge (`handlerOf`, `matched`, `sendJson`, `OK`).

**Dead / test-only / stale**
16. `build/wiring.js` is produced by every build and never loaded (only `wiring.json` is read).
17. `Server.call` is used only by `scenario.ts`, `leave.test-kit.ts`, `second-app.slow.test.ts` — no production caller (no UI starts an action; HTTP exposes no route for it).
18. `Server.store` / `Server.state` are exposed for the scenario and tests (`state.placed`, `state.docs`, `store.readSnapshot`).
19. `nodes.ts` `textOf` + its `lines` table (~25 lines) serve only `scenario/visitor.ts` and `nodes.test.ts`.
20. Stale citation: `scenario/counting.ts` banner cites "bridge/sync/document.ts `text`"; no `text` export exists there.
21. Stale doc: README's traffic table says "The whole scenario | 40" posts; the transcript test asserts `total: {"posts":38}`.
22. `view-pane.tsx` `useOpened`: on `Refused` it calls `setShowing(result)` even after unmount (`live` not checked on that branch).
23. The main checkout's `examples/hosted-app/build/` is stale (its interface lists `/lib/appkit/views._place…` externs, the pre-contract shape); this worktree has no `build/` and no `dist/`.
