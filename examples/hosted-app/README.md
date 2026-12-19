---
description: hosted-app — a leave app over an app contract (contract/, the host's only API) and one library on it (appkit): Vue-style components, one struct per component, each person's instance of a view passive state the host runs in their browser through one door and syncs by its persisted snapshot, diffed as JSON; a TypeScript bridge (sync, tab, server, HTTP) wires it between browser and server inside thin platform mocks (people, pages, Inbox, chat, duties, components), served as the example's backend and a React page, played in a scenario, and held to the contract alone by a second app on another library (stubkit); read before changing the example or the host API it exercises
status: active
last_updated: 2026-12-19
last_verified: 2026-12-19
tags: [example, hosted-apps, ui, components, reactivity, sync, snapshot, contract]
---

# hosted-app

A host runs many small apps written in Istalang. This example is one: a leave request, over an app contract
(`/lib/contract`), the one API host and apps share, and `appkit` (`/lib/appkit`), one library an app may build
on. Everything the app does is ista. The JavaScript beside it plays the host: a bridge between one server and a
browser per person, each a runtime over its own store, deploying the same build, inside a mock of the platform
around it.

## How it works

- **The contract is the host's only API** (`contract/`): the `App` value's slots and rules, the component format
  (each node a variant of `Node`, a drawing its nodes by path), the door into an instance and its inputs, and the
  host externs, each declared and documented once. The host's TypeScript mirrors it and names no appkit type or
  app word; a second app on another library (`stubapp/` on `stubkit/`) runs on the same host unchanged.
- **Components, Vue's way.** A component is a function of its props whose setup runs once. `state(initial)`
  makes a source in the view's graph; states are passed on boxed and read only inside `computed { … }`, so an
  edit re-evaluates only what read it. A read during setup is refused when it runs.
- **One struct per component** (`appkit/kit/`): each draws itself onto a `Canvas` in the contract's format and
  gives the buttons it shows, so nothing walks a tree case by case. `Node<E>` is `any(Component<E>)`, covariant
  in `E`, what the buttons respond: a `Node<Never>` fits any tree. A computed of a component is a component.
- **What may change is a `Reactive<T>`** (`T | Computed<T> | State<T>`), read with `valueOf` where it is drawn
  or pressed. **Children are `Children<T>`**: none, one, or nested arrays.
- **An instance per person, passive.** When a person opens a placed view, the code that showed it spawns their
  instance (`Views.open`): it mounts the view and parks for good, and the host drives it only through the door,
  in the person's browser. Every edit, press, new props and call outcome is a door call there; what an input
  means (an edit, a response the showing code awaits, a call, closing) is ista's.
- **Its persisted snapshot is what syncs.** A view's document, one per person, is the instance's snapshot as
  the runtime persists it to resume later, and its drawing. A door call runs in the tab at once, with no round
  trip; one post is in flight at a time, carrying the diff from the document's version to what the instance holds
  and every call made since. The server applies it only on that version, so a second tab that missed a change
  adopts the server's document and drops what was local, outcomes fed since its last accepted post included
  (appkit asks its queries again on every open).
  The server never runs a view.
- **Calls carry the checks.** A view reaches the server only through its calls: starting a slot the `app` value
  names (an action, a query), for the person whose tab posted it, if its `who` admits them; or delivering a value
  to the context that placed a view reaching them. Each outcome comes back as an input.
- **Pages** are props types that load (live, on the server) and draw themselves. Each visit runs the page's
  opener (appkit's `openPage<P>`) in the person's page context, which places the page's view there the first
  time and gives it the visit's props after; the person's instance then begins as any placed view's does.
- **Who sees what is ista.** Whether a slot's `Who` admits a person, the audience an Inbox view settles to when
  placed (`TurnsIn` taking turns) and whom it reaches then are the app's rules (`App.rules`, appkit's here),
  which the platform starts by key; it only keeps each audience's turn count.
- **Duties on the clock.** An Inbox view placed with a `Remind` reminds its audience (notices in `me`) after its
  wait and every period after, until answered; a schedule runs in a context of its own at each occurrence of its
  `When`, on the installation's wall clock (Tehran's, so the yearly reset falls on Nowruz).

## Layout

- **`contract/`** (`/lib/contract`): `app`, `people`, `places` (where a view is placed, and the externs placing,
  updating and releasing one), `components` (the component format), `views` (the door's inputs and output, and
  `Views`) and `store` (the table store's shapes and externs). Shapes and externs only; an app linking a library
  that links the contract symlinks the two to one copy (`leave/package.ista`).
- **`appkit/`** (`/lib/appkit`): one library over the contract. `computed` (the pull graph), `hooks` (states,
  computeds, `Reactive`, `Children`, `bind`, `query`), `kit/` (the components), `ui` (the kit and the hooks in one
  import), `drawing` (mount, the drawing, edits and presses by path), `views` (a passive instance, the showing
  code's API, and `views`, the `Views` an app fills `App.views` with), `pages`, `inbox`, `app` (its rules), `data`
  and `lookup`. `drawing.test.ista`, `rules.test.ista` and `duties.test.ista` hold its suites.
- **`leave/`**: the app. Every state of a view persists with it, so the request and the approver's comment are
  each person's draft; HR's page searches as HR types, its query a slot of the app.
- **`stubkit/`**, **`stubapp/`**: the smallest library over the contract (a counter view) and an app on it, which
  `second-app.slow.test.ts` runs on the unchanged host.
- **`bridge/`**: what an integration keeps, with no person directory, page, Inbox, node type or app rule in it.
  `contract.ts` the contract as TypeScript reads it; `sync/` JSON documents kept in step by version (rfc6902
  diffs, `istalang/json` text), knowing nothing of Istalang; `mirror/` a tab, restoring instances, calling their
  door and posting what each call made; `server/` the app's contexts and every person's document, running the
  calls a post carries; `http/` both ends of HTTP; `wire.ts` the `Transport` every end speaks; `seam.ts` what it
  needs of a platform; `program/` the build, loaded on Node or bundled in a page, and the world deploying it.
  dependency-cruiser keeps it from importing `platform/`, and `sync/` from the rest of it.
- **`platform/`**: thin mocks of what a real platform provides, replaced on integration: the installation's
  people and roles, pages, an Inbox and a chat (`me`, and its HTTP route), reminders and schedules on the clock,
  a table store, the components' React views, and the page: a person picker, the nav of their `me`, and the
  picked view open in their tab. It runs the app's rules (`app/rules.ts`); it decides none itself.
- **`server.ts`**, **`main.tsx`** and **`index.html`** compose the two: the backend the hosting mounts at
  `/hosted-app/api/`, on the wall clock and a memory store, so a restart loses every case; and the page.
- **`scenario/`**: the bridge's server in the mock platform and a tab per visit playing the app, its traffic
  counted by a transport wrapper, and its transcript test, which holds the tabs to it in-process and over HTTP
  alike. **`prepare.ts`** builds the app into the gitignored `build/`.

## Running it

From `examples/`, with the checkout built (`npm run build`): `npm run dev` serves the page at `/hosted-app/`
with its backend, to use as Sara, Ali or Hana; `npm run hosted-app:check` checks the contract, appkit and leave,
`npm run hosted-app:test` runs appkit's suites; `npm run hosted-app:scenario` builds the app and plays its scenario, printing each step
with the posts and bytes it cost. `scenario/scenario.slow.test.ts` holds the same scenario to its transcript.

| What happens | Posts | Up | Down |
|---|---|---|---|
| Opening the Leave page: the document, then its props fed | 1 | 6.8 KB | 14.7 KB |
| Four edits, each a door call and a post of its diff | 4 | 15.7 KB | 0.2 KB |
| A reload, every state kept | 1 | 3.4 KB | 15.8 KB |
| A new search: its post carries the query, its answer posted after | 2 | 8–10 KB | 0.2–0.3 KB |
| A search seen before | 1 | 4.4 KB | 0.1 KB |
| The whole scenario | 40 | | |

A diff of two snapshots holds the runtime's own machinery as well as the view's state, about 3.5 KB per edit
here; trimming it (stable ids, renumbering before diffing) is the runtime's later work, not the sync's.

The run also shows 30 days refused in the tab and Send then starting the case; the approver's comment surviving
a reload, Approve delivered and taken, and the case then closing the approval and the requester's followed view;
the case holding the requester's id while the approver's document, what his browser gets, doesn't; a reset
pressed in a part drawn from a query; the requester refused at HR's page; and the chat form's draft surviving a
reload, Send responding once, and the form set up again on its new props.
