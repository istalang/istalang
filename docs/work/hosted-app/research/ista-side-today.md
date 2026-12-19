---
description: Inventory of every .ista file in examples/hosted-app as of 2026-12-19 (contract, appkit, appkit/kit, leave, stubapp, stubkit) — per-file purpose, sizes, imports and public signatures; the component/computed/uikit model; how leave is written; every extern; what serves only the door/sync/rules/calls protocol vs app-facing value; by-type files; language limits that forced shapes; duplication and dead code. Read before deciding what the redesign keeps, moves or deletes.
status: active
last_updated: 2026-12-19
tags: [hosted-apps, research, inventory, appkit, contract, components, computed]
---

# hosted-app: the .ista side today

Paths are relative to `examples/hosted-app/`. "Code lines" = non-blank, non-comment lines
(`grep -cvE '^\s*(#.*)?$'`). 2725 raw lines in 71 `.ista` files; 9 of them are package/lock manifests.

## 1. Per file

### contract/ (`/lib/contract`, shapes + externs only)

| File | Code lines | Purpose |
|---|---|---|
| `contract/app.ista` | 60 | `App` value shape: slots (pages, actions, queries, schedules), `Rules`, `Who`, `When`, `RoleInfo` |
| `contract/components.ista` | 22 | Component wire format: `Tone`, `Node` enum (one variant per kit widget), `Drawing = Map<String, Node>` |
| `contract/people.ista` | 4 | `PersonId`, `Person`, `Viewer`, `PersonRoles<R>` |
| `contract/places.ista` | 16 | Where a view is placed (`Place`, `Audience`, `Reached`, `Remind`) + externs `Placed`, `dispose`, `place`, `update` |
| `contract/store.ista` | 17 | Table store shapes (`Table`, `Linked`, `Row`, `Op`, `Cond`, `Query`, `Change`, `Patch`) + externs `findRows`, `insertRow`, `updateRow` |
| `contract/views.ista` | 23 | Door protocol: `Input`, `Call`, `Outcome`, `Output`, `Views{open, door}` |
| `contract/package*.ista` | 8 | manifest, no links |

Imports: `app` ← `people`, `places`, `views`, `/std/time`; `components` ← `people`; `places` ← `people`, `/std/json`, `/std/time`; `store` ← `/std/json`, `/std/time`; `views` ← `components`, `people`, `/std/json`.

Public declarations:

- `contract/app.ista`
  - `enum Who<R> { Everyone, Roles(roles: Array<R>) }`
  - `struct RoleInfo { title: String }`
  - `struct Rules<R>` — `admits: fn(Who<R>, Array<R>) -> Bool`, `settle: fn(Audience<R>, Array<PersonRoles<R>>, Int) -> Reached<R>`, `reaches: fn(Reached<R>, PersonRoles<R>) -> Bool`, `occursAfter: fn(When, Zone, Time) -> Time?`, `remindAt: fn(Remind, Time, Int) -> Time?`
  - `struct Page<R, P> { title: String, who: Who<R> = Everyone, open: ista fn(Viewer, P), load: live async fn(Viewer) -> P }`
  - `struct Action<A, Res, R> { title: String, description: String, who: Who<R> = Everyone, run: ista async fn(Viewer, A) -> Res }`
  - `struct Query<X, Res, R> { who: Who<R> = Everyone, run: live async fn(Viewer, X) -> Res }`
  - `enum Month { Jan … Dec }`, `enum Weekday { Mon … Sun }`, `struct At { hour: Int = 0, minute: Int = 0 }`
  - `enum When { Daily(at), Weekly(day: Weekday, at), Monthly(day: Int, at), Yearly(month: Month, day: Int, at) }`
  - `struct Schedule<Res> { when: When, run: ista async fn(Time) -> Res }`
  - `struct App<R, Pages, Actions, Queries, Schedules>` (quoted in §3)
- `contract/components.ista`: `enum Tone { Neutral, Info, Success, Warning, Danger }`; `enum Node { TextField(label, value: String, errors: Array<String>, lines: Int), DateField(label, value: String, errors), NumberField(label, value: Int, errors, min: Int?, max: Int?), Toggle(label, value: Bool, errors), Button(label, tone: Tone, checks: Bool), Badge(label, tone), Stat(label, value: String), PersonName(id: PersonId), Heading(text), Text(markdown), Card(title), Section(title: String?), Table(columns: Array<String>), TableRow, Row, Column, Fragment, Closed }`; `type Drawing = Map<String, Node>`.
- `contract/people.ista`: `type PersonId = String`; `struct Person { id: PersonId, name: String }`; `struct Viewer { person: Person, lang: String }`; `struct PersonRoles<R> { id: PersonId, roles: Array<R> }`.
- `contract/places.ista`: `enum Place<R> { Here, Inbox(to: Audience<R>, following: Bool, due: Time?, remind: Remind?) }`; `enum Audience<R> { Member(id: PersonId), AnyOf(role: R), TurnsIn(role: R) }`; `enum Reached<R> { One(id: PersonId), AnyOf(role: R) }`; `struct Remind { after: Duration, every: Duration }`; externs (§4).
- `contract/store.ista`: `type RowId = String`; `struct Table<R> { key: String }`; `struct Linked<R> { key: String }`; `struct Row<R> { id: RowId, created: Time, updated: Time, data: R }`; `enum Op { Eq, Ne, Lt, Le, Gt, Ge }`; `struct Cond { field: String, op: Op, value: json.Json }`; `struct Query<R> { table: String, conds: Array<Cond> = [] }`; `struct Change { field: String, value: json.Json }`; `struct Patch<R> { table: String, id: RowId, changes: Array<Change> = [] }`; externs (§4).
- `contract/views.ista`: `enum Input { Event(node: String, value: json.Json), Props(props: json.Json), Answer(id: String, outcome: Outcome), Delivered(view: String, by: Person, value: json.Json) }`; `enum Call { Start(id, run: String, arg: json.Json), Deliver(id, view: String, value: json.Json) }`; `enum Outcome { Returned(value: json.Json), Running, Refused(why: String), Panicked }`; `struct Output { drawing: Drawing? = none, calls: Array<Call> = [], refused: String? = none }`; `struct Views { open: ista fn(String, Viewer), door: ista fn(Input) -> Output }`.

### appkit/ (`/lib/appkit`, links `/lib/contract`)

| File | Code lines | Purpose | Imports | Imported by |
|---|---|---|---|---|
| `computed.ista` | 86 | Pull-based reactive graph: `Graph`, `Source<T>`, `Computed<T>` with dynamic deps | — (no imports) | `hooks`, `kit/component` |
| `hooks.ista` | 164 | Vue-style hooks over the graph: `Hooks` per mount, `state`, `State`, `Bind`/`bind`, `computed`, `Reactive`, `valueOf`, `Children`/`flatten`, `query`/`Fetched`, mount-side `edit/values/needs/answer/reask` | `computed`, contract `people`, std `json`, `runtime` | `drawing`, `ui`, every `kit/*` |
| `drawing.ista` | 47 | `Mounted<E>`: `mount` (run setup once), `drawing()` (whole tree → `Drawing`), `input(path, value)` (edit or press) | `hooks`, `kit/component`, contract `components`, std `json` | `views`, `drawing.test` |
| `kit/component.ista` | 28 | Component model: `Act<E>`, `Pressable<E>`, `Canvas`, `trait Component<E>`, `type Node<E> = any(Component<E>)`, `put`, `drawAll`, `draw` for `Computed<C>` | `computed`, contract `components`, std `json` | `drawing`, `ui`, every `kit/*` widget |
| `kit/input.ista` | 13 | `Canvas.input(path, bind, node, errors)`: shared drawing step of every input widget | `hooks`, `kit/component`, contract `components` | `kit/textField`, `dateField`, `numberField`, `toggle` |
| `kit/*.ista` (15 widgets) | 8–44 each, 251 total | one struct + constructor fn + `draw` per widget | `hooks`, `kit/component`, contract `components` | `ui` |
| `ui.ista` | 19 | Re-export barrel: hooks + kit + `Tone` (an app imports from here) | all kit, `hooks`, contract `components` | `views`, `pages`, `inbox`, `drawing.test`, every `leave/live/*` |
| `views.ista` | 240 | The door implementation: passive instance (`_hold`, `_step`, `_event`), showing-code side (`create`, `place`, `display`, `show`, `update`, `next`, `showPage`, `_close`), `open`, `door`, `_delivered`, `const views = Views{open, door}` | `drawing`, `ui`, contract `components`, `places`, `people`, `views`, std `json`, `random`, `runtime`, `time`, `inbox` | `inbox`, `pages`, `leave/app`, `leave/ista/actions` |
| `inbox.ista` | 54 | Rules `settle`, `reaches`, `remindAt`; inbox placements `ask`, `post`, `follow` | `views`, `ui`, contract `people`, `places`, std `json`, `time` | `leave/app`, `leave/ista/process`, `rules.test`, `duties.test` |
| `pages.ista` | 9 | `trait PageProps { load, view }`, `openPage<P>` | `views`, `ui`, contract `people`, std `json` | `leave/app` |
| `app.ista` | 69 | Rules `admits`, `occursAfter` (+ `_months`, `_weekdays`, `_dayOf`, `_firstAfter`, `_atTime`) | contract `app`, std `time` | `leave/app`, `rules.test`, `duties.test` |
| `data.ista` | 48 | Table query/patch builders + `ista async` `find/first/insert/update` (delegated jobs) | contract `store`, std `json`, `random`, `runtime` | `leave/data/balances`, `leave/ista/schedules/yearlyReset` |
| `lookup.ista` | 6 | `live async` `find/first` (no commit) | contract `store`, std `json` | `leave/data/balances` |
| `drawing.test.ista` | 65 | mount/draw/edit/press/query tests | `drawing`, `ui`, contract `components`, `people` | — |
| `rules.test.ista` | 44 | `admits`/`settle`/`reaches` tests | `app`, `inbox`, contract | — |
| `duties.test.ista` | 72 | `occursAfter`/`remindAt` tests | `app`, `inbox`, contract | — |

Dependency graph (appkit internal, arrows = "imports"):

```
computed ← hooks ← drawing ← views ← inbox
   ↑         ↑        ↑        ↑  ↖ pages
   └── kit/component ─┘        │
          ↑   ↑                │
   kit/input  kit/<widget>* ← ui ┘ (views, pages, inbox import Node/Act via ui)
app (rules: admits, occursAfter)   data, lookup (store)   — standalone
```

Public signatures (appkit):

- `computed.ista`: `type Thunk<T> = inert fn() -> T`; `shared struct Graph { now: Int = 0 }`; `struct Source<T: Inert>`; `struct Computed<T: Inert>`; `fn source<T: Inert>(self: Graph, value: T) -> Source<T>`; `fn computed<T: Inert>(self: Graph, esc eval: Thunk<T>) -> Computed<T>`; `fn computed<T: Inert>(self: Graph, esc eval: Thunk<T>, initial: T) -> Computed<T>` (fold seed); `fn set<T: Inert>(self: Source<T>, esc value: T)`; `fn read<T: Inert>(self: Source<T>) -> T`; `fn read<T: Inert>(self: Computed<T>) -> T`; `fn op_call<T: Inert>(self: Computed<T>) -> T`. Private: `_Dependency`, `_Evaluated`, `_View`, `_computed`, `_unchanged`, `_tick`, `_track`.
- `hooks.ista`: `struct Need { run: String, arg: json.Json }`; `shared struct Hooks { graph, given, states, results: Source<Map<String, Result<json.Json, String>>>, answered, queries, setting }`; `fn hooks(given: Map<String, json.Json>) -> Hooks`; `fn setUp(self: Hooks, setup: fn() -> Unit)`; `fn drawIn(self: Hooks, draw: fn() -> Unit)`; `struct State<T: Inert> { key: String, _source: Source<T> }`; `fn state<T: Inert & Encodable & Decodable>(esc initial: T) -> State<T>`; `fn op_call<T: Inert>(self: State<T>) -> T`; `struct Bind<T: Inert> { key: String, path: String, value: Computed<T> }`; `fn bind<T: Inert>(self: State<T>) -> Bind<T>`; `fn bind<S: { [_]: Inert & Decodable } & Inert & Encodable, K in keyof(S)>(self: State<S>, field: K) -> Bind<S[K]>`; `fn computed<T: Inert>(esc eval: inert fn() -> T) -> Computed<T>`; `type Reactive<T: Inert> = T | Computed<T> | State<T>`; `fn valueOf<T: Inert>(value: Reactive<T>) -> T`; `type Children<T: Inert> = None | T | Array<Children<T>>`; `fn flatten<T: Inert>(children: Children<T>) -> Array<T>`; `enum Fetched<R> { Loading, Ready(value: R), Failed(message: String) }`; `fn query<X: Inert & Encodable & Decodable, R: Inert & Encodable & Decodable>(esc run: live async fn(Viewer, X) -> R, esc arg: Reactive<X>) -> Computed<Fetched<R>>`; `fn edit(self: Hooks, key, path: String, value: json.Json) -> Bool`; `fn values(self: Hooks) -> Map<String, json.Json>`; `fn needs(self: Hooks) -> Map<String, Need>`; `fn answer(self: Hooks, cached: String, esc value: Result<json.Json, String>)`; `fn reask(self: Hooks)`. Private: `_Held`, `_Op`, `_scope`, `_here`, `_at`, `_field`.
- `drawing.ista`: `struct Mounted<E: Inert> { hooks: Hooks, _root: Shared<Node<E>?> }`; `fn mount<P, E: Inert>(esc view: fn(P) -> Node<E>, esc props: P, given: Map<String, json.Json>) -> Mounted<E>`; `fn drawing<E: Inert>(self: Mounted<E>) -> Drawing`; `fn input<E: Inert>(self: Mounted<E>, path: String, value: json.Json) -> Result<Act<E>?, String>`. Private: `_Now`, `_now`.
- `kit/component.ista`: `enum Act<E> { Respond(value: E), Call(run: String, arg: json.Json) }`; `struct Pressable<E> { path: String, checks: Bool, act: inert fn() -> Act<E> }`; `shared struct Canvas { drawn: drawing.Drawing = [:], inputs: Map<String, (String, String)> = [:], errors: Bool = false }`; `trait Component<E> extends Inert { fn draw(self: Self, at: Canvas, path: String) -> Array<Pressable<E>> }`; `type Node<E> = any(Component<E>)`; `fn put(self: Canvas, path: String, esc node: drawing.Node)`; `fn drawAll<E>(self: Canvas, path: String, children: Array<Node<E>>) -> Array<Pressable<E>>`; `fn draw<C: Component<E>, E>(self: Computed<C>, at: Canvas, path: String) -> Array<Pressable<E>>`.
- `kit/input.ista`: `fn input<T: Inert>(self: Canvas, path: String, bind: Bind<T>, esc node: drawing.Node, errors: Array<String>)`.
- `views.ista`: `enum Given { Open(props: json.Json), Closed }`; `struct Acted<E> { by: Person, at: Time, value: E }`; `shared struct Shown<P, E> { key, title, acts: Inbox<_Delivered>, placed: places.Placed?, forget: Deferred<Ista> }`; `ista fn create<P: Encodable & Decodable & Sendable, E: Inert & Encodable = Never>(title: String, esc view: sendable fn(P) -> Node<E>, props: P) -> Shown<P, E>`; `ista fn showPage<P: …>(esc view: sendable fn(P) -> Node<Never>, props: P)`; `ista fn place<P, E, R: Encodable>(self: Shown<P, E>, at: Place<R>, once: Bool)`; `ista fn display<P, E>(shown: Shown<P, E>)`; `ista async fn show<P, E: Decodable>(shown: Shown<P, E>) -> Acted<E>`; `ista async fn show<P…, E…>(title: String, esc view: sendable fn(P) -> Node<E>, props: P) -> Acted<E>`; `ista fn update<P: Encodable, E>(self: Shown<P, E>, title: String, props: P)`; `ista async fn next<P, E: Decodable>(self: Shown<P, E>) -> Acted<E>`; `ista fn open(key: String, viewer: Viewer)`; `ista fn door(input: Input) -> Output`; `const views = Views{open, door}`. Private: `_Held`/`_held`, `_Instance`, `_hold`, `_decoded`, `_given`, `_callId`, `_event`, `_step`, `_here`, `_Delivered`, `_Door`, `_Open`/`_open`, `_doorFor`, `_close`, `_delivered`.
- `inbox.ista`: `fn settle<R>(to: Audience<R>, people: Array<PersonRoles<R>>, turn: Int) -> Reached<R>`; `fn reaches<R>(reached: Reached<R>, person: PersonRoles<R>) -> Bool`; `fn remindAt(remind: Remind, placed: Time, sent: Int) -> Time?`; `ista async fn ask<R: Encodable, P: …, E: Inert & Encodable & Decodable>(to: Audience<R>, title: String, esc view: sendable fn(P) -> Node<E>, props: P, due: Time? = none, remind: Remind? = none) -> Acted<E>`; `ista fn post<…>(to, title, view, props, due, remind) -> Shown<P, E>`; `ista fn follow<…>(to, title, view, props) -> Shown<P, E>`. Private `_inbox`.
- `pages.ista`: `trait PageProps { live async fn Self.load(viewer: Viewer) -> Self; fn Self.view(p: Self) -> Node<Never> }`; `ista fn openPage<P: PageProps & Encodable & Decodable & Sendable>(viewer: Viewer, props: P)`.
- `app.ista`: `fn admits<R>(who: Who<R>, roles: Array<R>) -> Bool`; `fn occursAfter(when: When, zone: Zone, after: Time) -> Time?`.
- `data.ista`: `fn query<R>(self: Table<R> | Linked<R>) -> Query<R>`; `fn compare<R, K in keyof(R)>(mut self: Query<R>, field: K, op: Op, esc value: R[K]) -> Query<R>`; `fn eq` ×2 (on table/linked, on query); `fn patch<R>(self: Table<R>, id: RowId) -> Patch<R>`; `fn set<R, K in keyof(R)>(mut self: Patch<R>, field: K, esc value: R[K]) -> Patch<R>`; `ista async fn find<R>(esc query: Query<R>, limit: Int = 100) -> Array<Row<R>>`; `ista async fn first<R>(esc query: Query<R>) -> Row<R>?`; `ista async fn insert<R>(table: Table<R>, esc row: R) -> RowId`; `ista async fn update<R>(esc patch: Patch<R>) -> Bool`.
- `lookup.ista`: `live async fn find<R: Decodable>(query: Query<R>, limit: Int = 100) -> Array<Row<R>>`; `live async fn first<R: Decodable>(query: Query<R>) -> Row<R>?`.

### leave/ (links appkit, contract; symlinks appkit's contract to its own)

| File | Code lines | Purpose | Imports (app-local) | Imported by |
|---|---|---|---|---|
| `app.ista` | 67 | the `App` value + empty `main` | appkit `app`,`inbox`,`pages`,`views`; contract `app`; `ista/actions`, `ista/process`, `ista/schedules/yearlyReset`, `data/balances`, `live/pages/*`, `models/Role` | host (by `--const app`) |
| `data/balances.ista` | 24 | `Balance` table + extern; `changeLeft` (ista), `daysLeft` (live), `leftOf` (ista), `findBalances` (live query) | appkit `data`,`lookup`; contract `people`,`store`; `settings` | `app`, `ista/actions`, `ista/process`, `yearlyReset`, `pageHome`, `pageTeam`, `teamTable` |
| `data/settings.ista` | 5 | `LeaveSettings { yearlyDays: Int = 26, remindAfter: Duration = 2d }`, `extern settings` | std `time` | `balances`, `actions`, `process`, `yearlyReset`, `pageTeam` |
| `ista/actions.ista` | 56 | actions `requestLeave`, `daysLeft`, `setLeft`, `reset`; `struct Nothing`, `struct SetLeft` | appkit `views`; `data/*`, `live/views/*`, `models/LeaveStatus`, `process` | `app`, `teamTable`, `daysLeftCard` |
| `ista/process.ista` | 46 | the case: `run(viewer, request)`, `_outcome` | appkit `inbox`; contract `people`,`places`; `data/*`, `live/views/approval`,`tracking`, `models/*` | `app`, `actions`, `pageHome` |
| `ista/schedules/yearlyReset.ista` | 9 | `yearlyReset(at: Time) -> Int` | appkit `data`; `data/*` | `app` |
| `live/components/panel.ista` | 10 | `panel<E>(title, note?, children)` = card + optional text | appkit `ui` | `approval`, `confirmSet`, `requestForm`, `tracking` |
| `live/components/requestFields.ista` | 9 | `requestFields(request: State<Request>, left: Int)` | appkit `ui`; `models/Request` | `pageHome`, `requestForm` |
| `live/components/rules.ista` | 14 | `rules()`: toggle-able rules text | appkit `ui` | `pageHome` |
| `live/components/status.ista` | 20 | `status(of: LeaveStatus)` with Cancel button | appkit `ui`; `models/Did`,`LeaveStatus` | `tracking` |
| `live/components/teamTable.ista` | 11 | `teamTable(lines: Array<Balance>)` with Reset buttons | appkit `ui`; `data/balances`, `ista/actions` | `pageTeam` |
| `live/pages/pageHome.ista` | 17 | `PageHomeProps { left }` + `load` + `view` | appkit `ui`; contract `people`; `data/balances`, `ista/process`, `models/Request`, components | `app` |
| `live/pages/pageTeam.ista` | 21 | `PageTeamProps { yearlyDays }` + `load` + `view` (search query) | appkit `ui`; contract `people`; `data/*`, `teamTable` | `app` |
| `live/views/approval.ista` | 20 | approver's view | appkit `ui`; `models/Did`; `panel` | `process` |
| `live/views/confirmSet.ista` | 19 | `enum Confirm`, `ConfirmSetProps`, `confirmSet` | appkit `ui`; contract `people`; `panel` | `actions` |
| `live/views/daysLeftCard.ista` | 7 | days-left card with a call button | appkit `ui`; `ista/actions` | `actions` (cycle: actions ↔ daysLeftCard) |
| `live/views/requestForm.ista` | 15 | `RequestFormProps`, `requestForm` | appkit `ui`; `models/Request`; `panel`, `requestFields` | `actions` |
| `live/views/tracking.ista` | 13 | requester's followed view | appkit `ui`; models; `panel`, `status` | `process` |
| `models/Did.ista` | 2 | `enum Decision { Approve, Reject }`, `enum Did { Decided(decision, comment: String), Cancel }` | — | `process`, `status`, `approval` |
| `models/LeaveStatus.ista` | 5 | `enum LeaveStatus { Waiting, Approved(comment), Rejected(comment), Withdrawn }` | — | `actions`, `process`, `status`, `tracking` |
| `models/Request.ista` | 4 | `struct Request { from: String = "", days: Int = 1, reason: String = "" }` | — | `process`, `requestFields`, `pageHome`, `requestForm`, `tracking` |
| `models/Role.ista` | 7 | `enum Role { Employees, Approvers, Hr }`, `fn roleInfo(role: Role) -> RoleInfo` | contract `app` | `app`, `process` |
| `package*.ista` | 21 | links appkit + contract, `"/lib/appkit:/lib/contract": Source.Symlink(path: "/lib/contract")` | | |

Note an import cycle: `ista/actions` imports `live/views/daysLeftCard`, which imports `requestLeave`/`Nothing` from `ista/actions`; and `teamTable` imports `reset` from `ista/actions` (views reach actions by function reference for `button(call:)`).

### stubkit/, stubapp/

| File | Code lines | Purpose |
|---|---|---|
| `stubkit/kit.ista` | 53 | Smallest `Views` impl: a counter. `struct Counting { title: String }`; `ista async fn hold(title)`; `ista fn show(title: String) -> places.Placed`; `ista fn open(key, viewer)`; `ista fn door(input: Input) -> Output`; `ista fn openPage(viewer, props: Counting)`; `const views = Views{open, door}`. Hand-writes a `Drawing` map. |
| `stubapp/app.ista` | 38 | Second `App`: one page (`home`), one action (`greet`), empty queries/schedules, trivial rules (`admits: fn(who, roles): true`, …), `views: kit.views`, empty `main`. |

Exists only to prove the host is held to the contract (`second-app.slow.test.ts`).

## 2. The component / computed / uikit model

### Reactive graph (`appkit/computed.ista`, independent of the host)
- Pull-based, one clock per `Graph` (`now`). Each node (`_Dependency`) has `changed`, `checked`, `reads`, `active`, `refresh: Thunk<Bool>`.
- `Source<T>`: `set` bumps `changed` only if the value differs (`!=`). `Computed<T>`: `refresh` re-evaluates and keeps the result only if unequal (`==` on `_Evaluated`).
- Reading (`read`, `op_call`) enters `_track`, the single non-generic function holding a `transient let view: _View?` (current graph, tick, reader). It brings the node up to date (recursively re-checking `reads`, evaluating if any changed after `checked`), then records the dep in the current reader. Dynamic dependencies: `reads` is reset each evaluation.
- Self-reads give the previous value (fold), `computed(eval, initial)` seeds it. Cycles permitted because every value is `inert` (proposal 14 per comment).
- Header cites `docs/work/done/computed/design.md` and "for FormBuilder".

### Hooks (`appkit/hooks.ista`)
- One `shared struct Hooks` per mount: `graph`, `given` (state values kept across remount), `states: Map<String, _Held>` (json set/read closures per state), `results` (a `Source` of query answers by cache key), `answered`, `queries` (need closures), `setting` flag.
- Current-hooks scope: `_scope(op: _Op)` holds `transient let current: Hooks?`; `setUp` runs setup with `setting = true`; `drawIn` runs a draw with `setting` false.
- `state(initial)`: setup-only (panics otherwise), keyed `#<index in setup>`; starts at `given[key]` decoded if present. Registers `_Held{set, value}` where `set(path, json)` writes a dotted field path through JSON (`_at`) then decodes to `T`.
- `State<T>` called `s()` reads the source; reading during setup panics ("reads them only inside `computed { … }`").
- `Bind<T> { key, path, value: Computed<T> }` = which state/field an input edits; `bind()` whole state, `bind(field)` one struct field (`K in keyof(S)`), reading via JSON round-trip `_field`.
- `computed { … }` = `_here()->graph.computed(eval)`.
- `Reactive<T> = T | Computed<T> | State<T>`, read by `valueOf`.
- `Children<T> = None | T | Array<Children<T>>`, `flatten`.
- `query(run, arg)`: `run` must be a top-level `live async fn(Viewer, X) -> R` (`runtime.keyOf`). Registers a `need()` closure giving `(cacheKey = "<startKey> <json arg>", Need{run, arg})` when unanswered; returns a `Computed<Fetched<R>>` reading `results`. `answer` records results and marks answered; `reask` clears `answered` so every query is asked again (on each open). **The query machinery (Need, results, answered, reask, keyOf) is shaped by the door's `Call.Start`/`Input.Answer` protocol**; the `Fetched` + computed-cache part is generic.

### Components (`appkit/kit/component.ista` + one file per widget)
- A component is a struct implementing `trait Component<E> extends Inert { fn draw(self, at: Canvas, path: String) -> Array<Pressable<E>> }`. `type Node<E> = any(Component<E>)`, covariant in `E` (what buttons respond), so `Node<Never>` fits any tree.
- A "component function" (e.g. `approval(p)`, `panel(...)`, `requestFields(...)`) is an ordinary fn returning `Node<E>`; it runs once at setup (Vue setup). Its states are made there.
- `draw` writes a contract `drawing.Node` variant at `path` onto `Canvas.drawn`, and returns the `Pressable`s it shows. Containers call `at.drawAll(path, children)` drawing child `i` at `path/i`. Root path `""`.
- `Computed<C>` of a component is a component (`draw` reads it and draws the result): the way to make structure follow state (`computed { match found(): … }`). Its subtree is set up anew on each re-evaluation, inside `drawIn` (so `state` there panics).
- `Canvas.input(path, bind, node, errors)` (kit/input.ista) records `inputs[path] = (bind.key, bind.path)` and `errors = true` if any.
- `Act<E> { Respond(value: E), Call(run: String, arg: json.Json) }`: what a button does, computed when pressed.

### Mount, draw, redraw, input (`appkit/drawing.ista`)
- `mount(view, props, given)`: makes `Hooks`, runs `view(props)` inside `setUp`, stores root `Node<E>`.
- `drawing()` → `_now()`: new `Canvas`, `root.draw(at, "")` inside `drawIn`, collects buttons by path. **Every draw redraws the whole tree**; only computeds whose sources changed re-evaluate. The host diffs (JSON) what changed.
- `input(path, value)`: draws once (`_now()`), then: input at path → `hooks.edit(key, field, value)` → `Ok(none)` or `Err("The value doesn't fit the input")`; button at path → if `checks` and any input shows an error → `Err("An input shows an error")`, else `Ok(act())`; else `Err("Nothing there takes it")`.
- Re-mount on new props: `views._step` calls `drawing.mount(view, newProps, oldHooks.values())`; states survive by order key.

### Kit widgets (each: struct, constructor, `draw`)

| File | Constructor(s) | Draws | Notes |
|---|---|---|---|
| `badge` | `badge(label: Reactive<String>, tone: Reactive<Tone> = Neutral) -> Node<Never>` | `Badge` | |
| `button` | `button<E: Inert>(label, respond: Reactive<E>, tone = Neutral, checks: Reactive<Bool> = true) -> Node<E>`; `button<X: Inert & Encodable, R>(label, call: ista async fn(Viewer, X) -> R, callArg: Reactive<X>, tone, checks) -> Node<Never>` | `Button` + one `Pressable` | `call` resolved by `runtime.keyOf` to a start key → `Act.Call` |
| `card` | `card<E = Never>(title: Reactive<String>, children: fn() -> Children<Node<E>>) -> Node<E>` | `Card` + children | |
| `column` / `row` | `column<E = Never>(children: fn() -> Children<Node<E>>) -> Node<E>` (row same) | `Column` / `Row` | |
| `section` | `section<E = Never>(title: Reactive<String>? = none, children) -> Node<E>` | `Section` | |
| `table` | `table<E = Never>(columns: Reactive<Array<String>>, rows: fn() -> Array<Children<Node<E>>>) -> Node<E>` | `Table`, `TableRow` per row, cells below | own row loop beside `drawAll` |
| `when` | `when<E = Never>(shown: Reactive<Bool>, children) -> Node<E>` | `Fragment` + children if shown | children set up once, survive hiding |
| `heading` | `heading(text: Reactive<String>) -> Node<Never>` | `Heading` | unused by leave |
| `text` | `text(markdown: Reactive<String>) -> Node<Never>` | `Text` | |
| `stat` | `stat(label: Reactive<String>, value: Reactive<String>) -> Node<Never>` | `Stat` | |
| `personName` | `personName(id: Reactive<PersonId>) -> Node<Never>` | `PersonName` | host renders the profile |
| `textField` | `textField(label, value: Bind<String>, lines: Reactive<Int> = 1, required: Reactive<Bool> = false)`; overload with `value: State<String>` | `TextField` | "Required" error when required and blank |
| `dateField` | `dateField(label, value: Bind<String>, required: Reactive<Bool> = true)` | `DateField` | Bind only |
| `numberField` | `numberField(label, value: Bind<Int>, min: Reactive<Int?> = none, max: Reactive<Int?> = none)` | `NumberField` | "At least/At most" errors; Bind only |
| `toggle` | `toggle(label, value: State<Bool>)` | `Toggle` | State only, never errors |

### Protocol-dependent vs independent

Independent of the host protocol (pure UI-in-ista):
- `computed.ista` entirely.
- `hooks.ista`: `Hooks` scope, `state`/`State`/`op_call`, `Bind`/`bind`/`_at`/`_field`, `computed`, `Reactive`/`valueOf`, `Children`/`flatten`, `Fetched`, `edit`, `values`.
- `kit/component.ista` model (`Component`, `Node<E>`, `Canvas`, `drawAll`, `Computed<C>` as component, `Pressable`), every kit widget's struct/constructor/`draw`, `kit/input.ista`, `drawing.ista` (`mount`, `drawing`, `input`).
- **Coupled to the contract only by the output format**: every `draw` writes `contract/components.ista` `Node` variants into `Drawing = Map<String, Node>` keyed by path, and `Canvas.drawn: drawing.Drawing`. Path-keyed flat map = the host's diff/sync format.

Dependent on today's protocol:
- `Act.Call(run: String, arg: json.Json)` and `button(call:, callArg:)`: start key via `runtime.keyOf`, JSON arg — shaped for `Call.Start`.
- `hooks.query` + `Need`/`results`/`answered`/`queries`/`needs`/`answer`/`reask`: shaped for `Call.Start` out, `Input.Answer` back, re-ask on `Input.Props`.
- `State` persistence via instance snapshot + `given` json (remount) is shaped for the snapshot-as-document sync.
- `input(path, json)` takes paths and JSON values because `Input.Event(node: String, value: json.Json)`.
- `views.ista` entirely (door, `_hold` park, `Given`, `_Door`, `_open`, `Call.Deliver`, `_delivered`, `Output`, `places.place/update`).
- `pages.ista` (`openPage` → `showPage` → `places.place` under `runtime.id()`).
- `inbox.ista` `ask/post/follow` (wrap `views.create` + `place(Place.Inbox…)`).

## 3. How an app author writes things today (leave/)

### `leave/app.ista` (full)

```ista
import admits, occursAfter from '/lib/appkit/app'
import reaches, remindAt, settle from '/lib/appkit/inbox'
import openPage from '/lib/appkit/pages'
import views from '/lib/appkit/views'
import Action, App, Page, Query, Rules, Schedule from '/lib/contract/app'
import * as actions from './ista/actions'
import * as process from './ista/process'
import * as yearlyReset from './ista/schedules/yearlyReset'
import findBalances from './data/balances'
import PageHomeProps from './live/pages/pageHome'
import PageTeamProps from './live/pages/pageTeam'
import Role, roleInfo from './models/Role'

const app = App:
  title: "Leave"
  summary: "Leave requests, the approver's decision, and days left"
  roles: roleInfo

  pages:
    leave: Page<Role, PageHomeProps>:
      title: "Leave"
      who: Roles([Role.Employees])
      open: openPage<PageHomeProps>
      load: PageHomeProps.load
    team: Page<Role, PageTeamProps>:
      title: "Team leave"
      who: Roles([Role.Hr])
      open: openPage<PageTeamProps>
      load: PageTeamProps.load

  actions:
    requestLeave: Action:
      title: "Request leave"
      description: "Shows the leave request form; a sent request goes to the approvers"
      who: Roles([Role.Employees])
      run: actions.requestLeave
    daysLeft: Action:
      title: "Days left"
      description: "The person's days of leave left"
      who: Roles([Role.Employees])
      run: actions.daysLeft
    setDaysLeft: Action:
      title: "Set days left"
      description: "Sets how many days of leave a person has left, once confirmed"
      who: Roles([Role.Hr])
      run: actions.setLeft
    sendRequest: Action:
      title: "Send a leave request"
      description: "Sends a filled leave request to the approvers"
      who: Roles([Role.Employees])
      run: process.run
    resetDaysLeft: Action:
      title: "Reset days left"
      description: "Resets a person's days of leave left to the yearly days"
      who: Roles([Role.Hr])
      run: actions.reset

  queries:
    findBalances: Query{who: Roles([Role.Hr]), run: findBalances}

  schedules:
    yearlyReset: Schedule:
      when: Yearly(month: Mar, day: 21)
      run: yearlyReset.yearlyReset

  # appkit's rules, filled in for the app's roles.
  rules: Rules<Role>:
    admits: admits<Role>
    settle: settle<Role>
    reaches: reaches<Role>
    occursAfter
    remindAt

  views: views

# A program built whole keeps every top-level function a host may start, so `runtime.keyOf` gives a
# key for every form and call the app's trees name, with no list (§17.3); building whole needs a
# `main`. The app has nothing to run there.
live async fn main(): ()
```

(Banner comment above it: slots are the only functions the host starts and the only ones a view's calls may name; views/Inbox items are not slots; settings and tables are typed externs bound at install.)

### `App` in `contract/app.ista` (full)

```ista
struct App<R, Pages: { [_]: { who: Who<R> } }, Actions: { [_]: { who: Who<R> } }, Queries: {
  [_]: { who: Who<R> }
}, Schedules: {}>:
  title: String
  summary: String = ""
  roles: fn(R) -> RoleInfo
  pages: Pages
  actions: Actions
  queries: Queries
  schedules: Schedules
  rules: Rules<R>
  views: Views
```

### A page (props, load, view) — `leave/live/pages/pageHome.ista`

```ista
struct PageHomeProps { left: Int }

live async fn PageHomeProps.load(viewer: Viewer):
  PageHomeProps{left: await daysLeft(viewer.person.id)}

fn PageHomeProps.view(p: PageHomeProps):
  const request = state(Request{})
  card("Leave") {[
    requestFields(request, p.left)
    rules()
    button("Send", call: run, callArg: request)
  ]}
```
Registered in `app.ista` as `Page<Role, PageHomeProps>{ title, who, open: openPage<PageHomeProps>, load: PageHomeProps.load }`. `openPage` (appkit/pages) → `views.showPage(P.view, props)` → places under `runtime.id()` on first visit, `places.update` after. `PageProps` trait is declared but `Page`'s fields are spelled by hand.

HR page with a query (`pageTeam.ista`):
```ista
fn PageTeamProps.view(p: PageTeamProps):
  const search = state("")
  const found = query(findBalances, search)
  card("Days left") {[
    stat("Yearly days", `${p.yearlyDays}`)
    textField("Search", search)
    computed {
      match found():
        case Loading: text("Searching…")
        case Failed(message): text(message)
        case Ready(lines): teamTable(lines)
    }
  ]}
```
The query function must also be a `queries:` slot in `app.ista` (else the host refuses the `Call.Start`).

### A process that shows a view and awaits a response — `leave/ista/process.ista`

```ista
ista async fn run(viewer: Viewer, request: Request) -> LeaveStatus:
  const by = viewer.person
  const title = `Leave from ${request.from}, ${request.days} days`
  const mine = inbox.follow(
    Audience.Member<Role>(by.id)
    title
    tracking
    struct{request, status: LeaveStatus.Waiting}
  )
  @Waypoint{"approval"}
  const did = await select:
    case inbox.ask(
      to: Audience.AnyOf(Role.Approvers)
      title: `Leave for ${by.name}, ${request.days} days`
      view: approval
      props: struct{
        requester: by.name
        days: request.days
        from: request.from
        reason: request.reason
      }
      remind: Remind{after: settings.remindAfter, every: 1d}
    ) as acted:
      acted.value
    case mine.next() as acted: acted.value
  const status = await _outcome(by.id, request, did)
  mine.update(title, struct{request, status})
  status
```
In the chat (`ista/actions.ista`):
```ista
ista async fn requestLeave(viewer: Viewer, args: Nothing) -> LeaveStatus:
  const left = await leftOf(viewer.person.id)
  const form = views.create(
    "Request leave"
    requestForm
    struct{left}
  )
  const sent = await views.show(form)
  form.update("Request leave", struct{left, sent: sent.value})
  await process.run(viewer, sent.value)
```
The view's response type `E` comes from its buttons' `respond:` (e.g. `button("Send", respond: request)` → `Request`; approval → `Did`). The view after response is changed by `update` with new props (requestForm switches on `p.sent`; confirmSet on `p.outcome`).

### An action — `ista/actions.ista`
```ista
ista async fn daysLeft(viewer: Viewer, args: Nothing):
  const days = struct{left: await leftOf(viewer.person.id)}
  views.display(views.create("Days left", daysLeftCard, days))
  days

struct SetLeft { person: PersonId, left: Int }

ista async fn setLeft(by: Viewer, args: SetLeft) -> Result<Int, String>:
  if args.left < 0: return Err("Days left can't be negative")
  const confirm = views.create("Set days left", confirmSet, struct{person: args.person, left: args.left})
  match (await views.show(confirm)).value:
    case No: confirm.update(…, struct{…, outcome: "Kept as it was"}); Err("Kept as it was")
    case Yes:
      await changeLeft(args.person) fn _: args.left
      confirm.update(…, struct{…, outcome: "Set"}); Ok(args.left)

ista async fn reset(by: Viewer, person: PersonId):
  await changeLeft(person) fn _: settings.yearlyDays
```
(abridged `setLeft`; see file.) Every action is `ista async fn(Viewer, A) -> Res`; `struct Nothing` is the no-arg placeholder.

### A schedule — `ista/schedules/yearlyReset.ista`
```ista
ista async fn yearlyReset(at: Time) -> Int:
  const rows = await data.find(balances.query(), limit: 10_000)
  for row in rows:
    _ = await data.update(balances.patch(row.id).set("left", settings.yearlyDays))
  rows.length()
```
Registered as `Schedule{ when: Yearly(month: Mar, day: 21), run: yearlyReset.yearlyReset }`.

### A view calling an action / a query
- Action from a button: `button("Request leave", call: requestLeave, callArg: Nothing)` (daysLeftCard), `button("Reset", call: reset, callArg: line.person, tone: Tone.Warning)` (teamTable), `button("Send", call: run, callArg: request)` (pageHome, `run` = process.run, registered as action `sendRequest`). Outcome comes back only as `refused` text; no result reaches the view.
- Query: `query(findBalances, search)` (pageTeam) → `Computed<Fetched<R>>`.

### Inbox / audience placement
`inbox.ask(to: Audience.AnyOf(Role.Approvers), title, view, props, remind: Remind{…})` awaits one response (once). `inbox.follow(Audience.Member<Role>(by.id), title, view, props)` returns a `Shown` held while the case runs; `mine.next()` awaits a response (Cancel). Who sees what = app `Rules.settle`/`reaches` (appkit/inbox).

### Data / tables externs
```ista
struct Balance { person: PersonId, left: Int }
extern balances: Table<Balance>

ista async fn changeLeft(person: PersonId, to: inert fn(Int) -> Int):
  const row = await data.first(balances.eq("person", person))
  const left = to(_leftOf(row))
  match row:
    case None: _ = await data.insert(balances, Balance{person, left})
    case row: _ = await data.update(balances.patch(row.id).set("left", left))

live async fn daysLeft(person: PersonId) -> Int:
  _leftOf(await lookup.first(balances.eq("person", person)))

ista async fn leftOf(person: PersonId) -> Int:
  _leftOf(await data.first(balances.eq("person", person)))

live async fn findBalances(viewer: Viewer, search: String) -> Array<Balance>:
  const rows = await lookup.find(balances.query(), limit: 500)
  rows.map(fn row: row.data).filter(fn line: line.person.includes(search))
```
Settings: `struct LeaveSettings { yearlyDays: Int = 26, remindAfter: Duration = 2d }` + `extern settings: LeaveSettings`.

## 4. Every extern

| Declaration | Where | Called / bound by |
|---|---|---|
| `extern shared struct Placed` | `contract/places.ista:38` | held by `views.ista` (`Shown.placed`, `_Door.placed`), `stubkit/kit.ista` (`_Placed.pages`), returned by `stubkit.show` (stubapp `greet` holds it) |
| `extern fn dispose(self: Placed)` | `contract/places.ista:39` | no ista caller; run implicitly when a `Placed` holder is released; host binds `'places.dispose'` (`bridge/server/running.ts:109`) |
| `extern fn place<R: Encodable>(key: String, at: Place<R>, title: String, props: json.Json) -> Placed` | `contract/places.ista:40` | `appkit/views.ista` `showPage`, `place`; `stubkit/kit.ista` `show`, `openPage`; host `'places.place'` (`bridge/server/running.ts:89`) |
| `extern fn update(key: String, title: String, props: json.Json)` | `contract/places.ista:41` | `appkit/views.ista` `showPage`, `_close`, `update`; host `'places.update'` (`running.ts:104`) |
| `extern live async fn findRows<R: Decodable>(query: Query<R>, limit: Int) -> Array<Row<R>>` | `contract/store.ista:37` | `appkit/data.ista` `find` (via `runtime.delegate`), `appkit/lookup.ista` `find`; host `'store.findRows'` (`platform/store.ts:25`, ignores the query) |
| `extern live async fn insertRow<R: Encodable>(op: String, table: String, row: R) -> RowId` | `contract/store.ista:39` | `appkit/data.ista` `insert`; `platform/store.ts:29` |
| `extern live async fn updateRow<R>(op: String, patch: Patch<R>) -> Bool` | `contract/store.ista:41` | `appkit/data.ista` `update`; `platform/store.ts:34` |
| `extern balances: Table<Balance>` | `leave/data/balances.ista:11` | `balances.ista` (`changeLeft`, `daysLeft`, `leftOf`, `findBalances`), `yearlyReset.ista`; bound by `platform/installation.ts` |
| `extern settings: LeaveSettings` | `leave/data/settings.ista:9` | `balances._leftOf`, `actions.reset`, `process` (remindAfter), `yearlyReset`, `pageTeam.load`; bound by `platform/installation.ts` |

No other extern in these files (stubkit/stubapp declare none).

## 5. Protocol-only vs app-facing value

### Exists only to serve door / sync / rules / calls (deletion candidates under the new design)
- `contract/views.ista` whole (`Input`, `Call`, `Outcome`, `Output`, `Views`).
- `contract/app.ista`: `Rules<R>` (whole struct), `App.rules`, `App.views`, `App.queries` (if queries become plain messages), `Page.open` (host-run opener), the `Query<X, Res, R>` slot type.
- `contract/places.ista`: `Place`, `Reached`, `Placed`/`dispose`/`place`/`update` externs (if views are spawned workflow instances talking by message). `Audience`/`Remind` are app-facing concepts but encoded for host-side rule evaluation.
- `contract/people.ista` `PersonRoles<R>` (exists for `Rules.settle/reaches`).
- `appkit/views.ista` whole (240 code lines): `_hold` park, `_step`, `_event`, `Given`, `_Door`, `_Open`, `_held`, `door`, `open`, `_delivered`, `_callId`, the takes/once/taken compare-and-set, `views` const.
- `appkit/inbox.ista` `settle`, `reaches`; `appkit/app.ista` `admits` (host-evaluated rules). `remindAt`/`occursAfter` are host-run "duty" rules.
- `appkit/pages.ista` `openPage` (and `views.showPage`).
- `appkit/hooks.ista` query transport parts: `Need`, `results`, `answered`, `queries`, `needs`, `answer`, `reask`, `runtime.keyOf` start-key naming.
- `appkit/kit/component.ista` `Act.Call(run: String, arg: json.Json)` + `button(call:, callArg:)` start-key encoding.
- `appkit/drawing.ista` `input(path, json)` path/JSON addressing (the dispatch logic is reusable; the addressing is the door's).
- `stubkit/`, `stubapp/` whole (prove host ↔ contract only).
- `appkit/rules.test.ista` (rules), parts of `appkit/duties.test.ista`, `appkit/drawing.test.ista` `drawsFailure`/`asksAgain` (query transport).
- `main` stubs in `leave/app.ista` and `stubapp/app.ista` (build-whole workaround).
- package symlink lines `"/lib/appkit:/lib/contract": Source.Symlink(...)` (two-copies-of-contract workaround).

### App-facing value (keep / move)
- `appkit/computed.ista` (graph), `hooks.ista` core (`state`, `State`, `Bind`, `bind`, `computed`, `Reactive`, `valueOf`, `Children`, `flatten`, `Fetched`, `edit`, `values`), `kit/component.ista` model, all 15 kit widgets, `kit/input.ista`, `drawing.ista` (`mount`, `drawing`, input dispatch), `drawing.test.ista` (`drawsShown`, `editsAtPath`, `decidesPress`).
- `contract/components.ista` `Node`/`Tone`/`Drawing` (the render format — host still has to render something).
- `appkit/data.ista` builders (`query`, `eq`, `compare`, `patch`, `set`) and `find/first/insert/update`; `contract/store.ista` shapes + externs (if tables stay host-provided).
- `appkit/app.ista` `occursAfter` + `contract/app.ista` `When`/`Month`/`Weekday`/`At`/`Schedule` (schedules stay in `app.ista`) — but its placement is "rules" today.
- `appkit/inbox.ista` `ask`/`follow`/`post` as the authoring API shape (await a response from an audience; follow; reminders), independent of how it is transported.
- `contract/app.ista` `App.title/summary/roles`, `RoleInfo`, `Who<R>`, `Page.title/who/load`, `Action.title/description/who/run`.
- All of `leave/` business code: models, process, actions, schedule, views, components, pages, data.

## 6. By-type files and the features their contents belong to

appkit:
- `hooks.ista` (by type "hooks"): reactive state (`state`, `State`, `Bind`, `bind`, `_at`, `_field`) → **state/forms**; `computed`, `Reactive`, `valueOf` → **reactivity**; `Children`, `flatten` → **components/containers**; `query`, `Fetched`, `Need`, `answer`, `reask`, `needs` → **queries/server reads**; `Hooks` scope/`setUp`/`drawIn` → **mount**.
- `ui.ista`: a re-export barrel (`export … from`), by type "everything UI" — no own feature.
- `app.ista`: named after the contract file; holds `admits` (**roles/access**) and `occursAfter` + date helpers (**schedules**).
- `inbox.ista`: mixes **inbox placement** (`ask`, `post`, `follow`) with host rules `settle`/`reaches` (**audience/roles**) and `remindAt` (**reminders**).
- `data.ista` vs `lookup.ista`: one feature (**tables**) split by execution mode (ista vs live).
- `views.ista`: **view instance runtime** + **showing API** + **pages** (`showPage`) in one file.
- Tests named by what they test across files: `rules.test.ista` (app.ista + inbox.ista), `duties.test.ista` (app.ista + inbox.ista).

leave (folder layout is by type: `ista/`, `live/{components,pages,views}/`, `models/`, `data/`):
- **Leave request feature** spans `models/Request`, `models/Did`, `models/LeaveStatus`, `ista/process`, `ista/actions.requestLeave`, `live/views/requestForm`, `approval`, `tracking`, `live/components/requestFields`, `status`, `panel`, `rules`, `live/pages/pageHome`.
- **Balances / days left** spans `data/balances`, `data/settings`, `ista/actions.daysLeft/setLeft/reset`, `ista/schedules/yearlyReset`, `live/views/daysLeftCard`, `confirmSet`, `live/components/teamTable`, `live/pages/pageTeam`.
- **Roles**: `models/Role`.
- `ista/` vs `live/` is execution-mode naming, not features; `live/views/*` are plain `fn` (not `live`), so the folder name is misleading.

contract: by protocol aspect (`app`, `components`, `people`, `places`, `store`, `views`) — acceptable as a contract, but `places` and `views` are both "showing a view".

## 7. Language limitations that forced a shape

From `istalang-wishlist.md`:
1. **Browser projection of the build** — the browser bundle carries the whole program; wanted: strip bodies the view instance can't reach (server-only queries, case logic, actions).
2. **States and computeds in their scopes** — "P24, and a check that a `state`/`computed` is created and read only in the scope it belongs to" (today: runtime panics in `hooks.ista`).
3. **A host runtime without the emitter** — `istalang/runtime` ships codegen's emitter to the browser.
4. **Rules and wiring the host reads** — host starts each rule via one `live.start` per question, binding every extern to refuse; wants pure-function starts binding none, and batched questions.
5. **One build for a program and its constants** — host builds twice (`--const app` keeps only const's functions; host deploys the whole program). Related: the empty `live async fn main(): ()` in both apps ("building whole needs a `main`").
6. **An enum case's ordinal** — `appkit/app.ista` keeps `_months`/`_weekdays` arrays only to `indexOf` a case.
7. **An instance that only waits for calls** — passive instance parks on `await Inbox.create<Never>().receive()` (views `_hold`, stubkit `hold`, stubapp `greet`), leaving a future and waiter in every snapshot; wants end-but-callable or `park()`.
8. **A call that reads an instance without committing** — every door call commits; drawing kept beside the snapshot in the document.
9. **A library filling an app's slots with a call** — top-level const may hold no call, so no `rules<R>()` / `page<R, P>(title, who)`; leave spells `Rules` and each `Page` field by field.
10. **One copy of a shared dependency** — app must symlink appkit's contract to its own (`"/lib/appkit:/lib/contract": Source.Symlink(path: "/lib/contract")`).

From comments in code:
- `computed.ista`: single non-generic `_track` holding the transient so every `Computed<T>` shares one view (proposal 13); every value inert so cycles allowed (proposal 14). Same reason for one non-generic `Hooks` per mount and `_scope` (hooks.ista header).
- `hooks.ista`: states keyed by setup order (`#n`), so remount keeps values; states made during setup only ("a computed that made one would make another each time it evaluates").
- `data.ista`: write op key generated with `random.uuid()` in the segment and passed as an argument "until proposal 9's `runtime.jobKey()` names the job itself"; all reads/writes `runtime.delegate`d as jobs (§14).
- `views.ista`: `show` on a `Never`-response view refused by `E: Decodable`; `ista const _held`/`_open` (ista-only shared state per instance) distinguish an instance from a showing context.
- `leave/app.ista`: whole-program build so `runtime.keyOf` keys every function the trees name (§17.3), hence `main`.
- `kit/component.ista`: `Node<E> = any(Component<E>)` relies on covariance in `E` (§8.3) because `E` occurs only in `draw`'s result.
- `hooks.Children` comment: children kept unread so "a computed of a component is a component" (reading it at setup would draw once).
- Interpolated `hooks._at`/`_field` go through JSON to set/read a struct field because there is no typed field-path update.

## Byproduct: duplication, double standards, dead code

Duplication:
- `appkit/data.ista` `find`/`first` (ista, delegated) vs `appkit/lookup.ista` `find`/`first` (live): same two functions twice by execution mode.
- `leave/data/balances.ista` `daysLeft` (live) vs `leftOf` (ista): same body, two modes.
- `requestFields` + `state(Request{})` + Send button repeated in `pageHome.view` and `requestForm` (Send differs: `call: run` vs `respond: request`).
- `confirmSet` update calls in `setLeft` repeat the full props struct twice.
- Park idiom `_ = await Inbox.create<Never>().receive()` three times (`views._hold`, `stubkit.hold`, `stubapp.greet`).
- `fn _here() -> Place<Never>: Place.Here` in both `appkit/views.ista` and `stubkit/kit.ista`.
- `kit/table.ista` hand-loops rows beside `Canvas.drawAll`.
- Each kit widget repeats `import * as drawing … ; import Reactive, valueOf …; import Canvas, Node, Pressable …` and a `draw` returning `[]`.
- `inbox.ask/post/follow` repeat the same `views.create` + `shown.place(_inbox(…))` body with one flag differing; `_inbox` is just `Place.Inbox(...)`.

Double standards (two ways for one thing):
- Two server-call paths from a view: `button(call:)` → `Act.Call` → `Call.Start` (result discarded, only `refused` shown) vs `query()` → `Need` → `Call.Start` (result cached and drawn). Two slot kinds for them (`actions` vs `queries`).
- Input widgets disagree on what they take: `textField` takes `Bind<String>` or `State<String>`; `dateField`/`numberField` only `Bind`; `toggle` only `State<Bool>`. `required` defaults: `textField` false, `dateField` true.
- Two placement APIs: `views.display` / `views.show` (chat) vs `inbox.ask/post/follow`; plus `views.showPage` for pages and stubkit's own.
- Pages: `trait PageProps` exists but `Page` slot is filled by hand (`open: openPage<P>`, `load: P.load`).
- `views.show` has two overloads: `show(shown)` and `show(title, view, props)`.
- Name collisions: `Query` (contract/app slot) vs `Query<R>` (contract/store); `Row` (store row) vs `Row<E>` (kit/row struct); `When` (schedule enum) vs `When<E>` (kit/when struct); `Node` (contract enum) vs `Node<E>` (appkit type); `update` (places extern) vs `Shown.update`; `_Held` in both `hooks.ista` and `views.ista` (different meanings); `input` (kit/input `Canvas.input`) vs `Mounted.input`; module alias `drawing` = contract components inside kit files while `appkit/drawing.ista` is another module.
- Rules: role check `admits` is host-called ista, yet the new direction says roles are checked in ista by the app itself.

Dead / unused (in .ista; host TS not counted):
- `appkit/inbox.ista` `post` — no caller.
- `appkit/views.ista` `show(title, view, props)` 3-arg overload — no caller.
- `appkit/kit/heading.ista` `heading` — exported via `ui`, no app or test use.
- `contract/store.ista` `Linked<R>` — only in `data.query/eq` signatures; no app declares one.
- `Op` cases other than `Eq` — only `eq` builds conds; `compare` only called by `eq`. Platform mock `findRows` ignores conds anyway (`platform/store.ts:3`).
- `computed(eval, initial)` fold overload in `computed.ista` — no caller found in these files.
- `Outcome.Running` — only matched by `case _` in `views._step`.
- `contract/app.ista` `Page.open` gets `Viewer` that `openPage` ignores (`viewer` unused).
- `stubapp/app.ista` `const placed = kit.show(...)` holds only to keep it alive.

Stale docs:
- `appkit/ui.ista` header example uses `state("", sync: 2s)` (no `sync` parameter exists) and `panel(...)` (a leave component, not appkit).
- `leave/live/components/rules.ista` comment: "the rules' toggle stays in the browser" / pageHome: "the rules' toggle stays in the browser" — every state persists with the instance (README: "Every state of a view persists with it"), so not browser-only.
- `appkit/pages.ista` header calls `load`/`view` "statics"; `computed.ista` header says "for FormBuilder".

Possible hazards seen (not verified by running):
- `hooks.query` pushes a `need` closure into `here->queries` each time it is called; a `query` made inside a `computed { … }` node (set up anew on each re-evaluation under `drawIn`) would append another each time, never removed.
- A press does two whole-tree draws: `Mounted.input` draws via `_now()`, then `_step` calls `drawing()` again.
