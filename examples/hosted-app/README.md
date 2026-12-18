---
description: hosted-app — a leave app on a host's app library (appkit): Vue-style components, one struct per component, each person's copy of a view a spawned instance resumed in the browser while the server's copy stays the authority (synced states, queries, presses), one post per view; build.sh + run.mjs play a server and browsers; read before changing the example or the host API it exercises
status: active
last_updated: 2026-12-18
tags: [example, hosted-apps, ui, components, reactivity, sync, query]
---

# hosted-app

A host runs many small apps written in Istalang. This example is one: a leave request, over `appkit`, a stub of
the library such a host gives its apps (`/lib/appkit`). Everything the app does is ista. The JavaScript beside it
plays the host: one server and a browser per person, each a runtime over its own store, deploying the same build.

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

## Layout

- **`appkit/`** (`/lib/appkit`): `computed` (the pull graph), `hooks` (states, computeds, `Reactive`, `Children`,
  `bind`, `query`), `kit/` (the components), `ui` (the kit and the hooks in one import), `drawing` (mount,
  patches, presses), `views` (the copy's loop and the showing code's API), `pages`, `inbox`, `app` (the slots an
  app fills), and the stub host's `data`, `lookup`, `people`. `drawing.test.ista` holds its suite.
- **`leave/`**: the app. The request on the Leave page and in the chat syncs, and so does the approver's
  comment; the rules toggle is local; HR's page searches as HR types.
- **`build.sh`**, **`run.mjs`**, **`scenario.mjs`** and **`host/`**: the host's side (below).

## Running it

`ista check` passes in both packages, and `ista test drawing.test.ista` in `appkit`. With the checkout built
(`npm run build`), `./build.sh <dir> && node run.mjs <dir>` builds the app and plays its scenario, printing each
step with the posts and bytes it cost. `test/hosted-app.slow.test.ts` runs the same scenario on the sources and
holds it to its transcript.

| What happens | Posts | Up | Down |
|---|---|---|---|
| Opening the Leave page: the copy's first snapshot (brotli) plus `Mount` | 1 | 28 B | 1.1 KB |
| Four edits, local and synced | 0 | 0 | 0 |
| The synced request settles (3 edits) | 1 | 202 B | 2 B |
| A reload, with the draft | 1 | 28 B | 1.2 KB |
| A new search | 1 | 81–86 B | 79–122 B |
| A search seen before | 0 | 0 | 0 |
| The whole scenario | 22 | 1.5 KB | 10.7 KB |

The run also shows 30 days refused by the server's copy and Send then starting the case; the followed view
getting the case's new props pushed; the approver's comment surviving a reload, Approve taken and a second press
refused once the view is closed; the case holding the requester's id while the approver's copy, what his browser
gets, doesn't; a reset pressed in a part drawn from a query; the requester refused at HR's page; and the chat
form's draft surviving a reload, Send responding once, and the form set up again without the form.
