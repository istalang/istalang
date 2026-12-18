---
description: hosted-app — a leave app on a host's app library (appkit): Vue-style components, one struct per component, each person's copy of a view a spawned instance resumed in the browser while the server's copy stays the authority (synced states, queries, presses), one post per view; a TypeScript bridge (server, tab, wire, HTTP) wires it between browser and server inside thin platform mocks (people, pages, Inbox, chat, duties, components), served as the example's backend and a React page, and played in a scenario; read before changing the example or the host API it exercises
status: active
last_updated: 2026-12-18
last_verified: 2026-12-18
tags: [example, hosted-apps, ui, components, reactivity, sync, query]
---

# hosted-app

A host runs many small apps written in Istalang. This example is one: a leave request, over `appkit`, a stub of
the library such a host gives its apps (`/lib/appkit`). Everything the app does is ista. The JavaScript beside it
plays the host: a bridge between one server and a browser per person, each a runtime over its own store, deploying
the same build, inside a mock of the platform around it.

## How it works

- **Components, Vue's way.** A component is a function of its props whose setup runs once. `state(initial)`
  makes a source in the view's graph; states are passed on boxed and read only inside `computed { … }`, so an
  edit re-evaluates only what read it. A read during setup is refused when it runs.
- **One struct per component** (`appkit/kit/`): each draws itself through a `Drawing` and gives the buttons it
  shows, so nothing walks a tree case by case. `Node<E>` is `any(Component<E>)`, covariant in `E`, what the
  buttons respond: a `Node<Never>` fits any tree. A computed of a component is a component, a part whose shape
  follows state.
- **What may change is a `Reactive<T>`** (`T | Computed<T> | State<T>`), whichever the caller has, read with
  `valueOf` where it is drawn or pressed. **Children are `Children<T>`**: none, one, or nested arrays.
- **A copy per person.** Showing a view registers it with a typed `begin` in the showing code's context; when a
  person opens it, that spawns `serve`, the person's copy, an instance holding only the view, its props and its
  states. The browser resumes the same loop from the copy's first snapshot. Local edits never leave the browser.
- **The server's copy is the authority.** States made with `sync:` are the person's draft there; queries
  (`query(run, arg)`) run there for its viewer, cached per argument in every copy; a press is decided by its own
  drawing, so a hidden or invalid button can't be forged.
- **One way in.** A single post per view opens it, sends settled synced edits, asks for a missing query, or
  carries a press. A drawing is patches: only the nodes that changed, by path.
- **Pages** are props types that load (live, on the server) and draw themselves: `Page<Role, PageHomeProps>`.
- **Who sees what is ista.** Whether a slot's `Who` admits a person, the audience an Inbox view settles to when
  placed (`TurnsIn` taking turns, the role's members in the directory's order) and whom it reaches then are
  `appkit`'s rules (`App.rules`), which the platform starts by key; it only keeps each audience's turn count.
- **Duties on the clock.** An Inbox view placed with a `Remind` reminds its audience (notices in `me`) after its
  wait and every period after, until answered; a schedule runs in a context of its own at each occurrence of its
  `When`, on the installation's wall clock (Tehran's, so the yearly reset falls on Nowruz). When each falls due is
  `appkit`'s rules too; the server keeps only what happened, and the backend waits on the wall clock for the next.

## Layout

- **`contract/`** (`/lib/contract`): the host's only API, which apps and the host both build on: `app` (the
  `App` value's slots and the rules' shapes), `people`, `places` (where a view is placed, and the host externs
  placing one) and `store` (the table store's shapes and externs). Shapes and externs only, no implementation;
  an app linking a library that links the contract symlinks the two to one copy (`leave/package.ista`).
- **`appkit/`** (`/lib/appkit`): one library over the contract. `computed` (the pull graph), `hooks` (states,
  computeds, `Reactive`, `Children`, `bind`, `query`), `kit/` (the components), `ui` (the kit and the hooks in one
  import), `drawing` (mount, patches, presses), `views` (the copy's loop and the showing code's API: the bridge's
  seam), `pages`, `inbox`, `app` (its rules, which an app fills `App.rules` with), `data` and `lookup` (the
  store's queries). `drawing.test.ista`, `rules.test.ista` and `duties.test.ista` hold its suites.
- **`leave/`**: the app. The request on the Leave page and in the chat syncs, and so does the approver's
  comment; the rules toggle is local; HR's page searches as HR types.
- **`bridge/`**: what an integration keeps, wiring an ista app's views between browser and server, with no
  person directory, page, Inbox, node type or app rule in it. `wire.ts` is the contract every transport speaks
  (`Transport`: post, listen); `seam.ts` what it needs of a platform (who a person is, which views reach whom,
  the platform's externs), which it hears where the app placed each view; `program/` the build, loaded on Node
  or bundled in a page, and the world deploying it; `server/` the authority, holding the app's contexts and
  every copy; `http/` both ends of HTTP, a post settling once the pushes it caused are handled, as in-process;
  `client/` a tab, resuming copies, keeping their drawing current and posting what the server's copy must see.
  dependency-cruiser keeps it from importing `platform/`.
- **`platform/`**: thin mocks of what a real platform provides, replaced on integration: the installation's
  people and roles, pages, an Inbox and a chat (`me`, and its HTTP route), reminders and schedules on the clock,
  a table store, the components' React views, and the page: a person picker, the nav of their `me`, and the
  picked view open in their tab, its synced edits settling after their debounce. It runs appkit's rules
  (`app/rules.ts`); it decides none itself.
- **`server.ts`**, **`main.tsx`** and **`index.html`** compose the two: the backend the hosting mounts at
  `/hosted-app/api/`, on the wall clock and a memory store, so a restart loses every case; and the page.
- **`scenario/`**: the bridge's server in the mock platform and a tab per visit playing the app, its traffic
  counted by a transport wrapper, and its transcript test, which holds the tabs to it in-process and over HTTP
  alike. **`prepare.ts`** builds the app into the gitignored `build/`.

## Running it

From `examples/`, with the checkout built (`npm run build`): `npm run dev` serves the page at `/hosted-app/`
with its backend, to use as Sara, Ali or Hana; `npm run hosted-app:check` checks both packages,
`npm run hosted-app:test` runs appkit's suites; `npm run hosted-app:scenario` builds the app and plays its scenario, printing each step
with the posts and bytes it cost. `scenario/scenario.slow.test.ts` holds the same scenario to its transcript.

| What happens | Posts | Up | Down |
|---|---|---|---|
| Opening the Leave page: the copy's first snapshot plus `Mount` | 1 | 28 B | 7.5 KB |
| Four edits, local and synced | 0 | 0 | 0 |
| The synced request settles (3 edits) | 1 | 202 B | 2 B |
| A reload, with the draft | 1 | 28 B | 7.6 KB |
| A new search | 1 | 81–86 B | 79–122 B |
| A search seen before | 0 | 0 | 0 |
| The whole scenario | 22 | 1.5 KB | 68.4 KB |

The run also shows 30 days refused by the server's copy and Send then starting the case; the followed view
getting the case's new props pushed; the approver's comment surviving a reload, Approve taken and a second press
refused once the view is closed; the case holding the requester's id while the approver's copy, what his browser
gets, doesn't; a reset pressed in a part drawn from a query; the requester refused at HR's page; and the chat
form's draft surviving a reload, Send responding once, and the form set up again without the form.
