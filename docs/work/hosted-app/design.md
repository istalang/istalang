---
description: final shape of the hosted-app example — package layout, the host's server/client split, the wire contract between browser and server, and what each runs; read before building or examining any hosted-app phase
owner: tech-lead
status: active
applies_to: examples/hosted-app
last_verified: 2026-12-18
last_updated: 2026-12-18
tags: [example, hosted-apps, host, wire, react, server]
---

# hosted-app — design

## What it is

A host running small Istalang apps, played for one app (`leave`) over its app library (`appkit`). It is
a full example the way FormBuilder is: an npm workspace package in TypeScript, with a browser UI people
use and a Node backend that runs the workflows. Everything the app does stays ista (`appkit/`, `leave/`,
untouched by this task except where a phase finds a bug); the TypeScript plays the host.

The same split holds as today: the browser's copy of a view holds only the view, its props and its
states (the UI data); the server holds the cases and every copy, and is the authority on synced
states, queries and presses.

## Package

`examples/hosted-app` becomes the root's second workspace, shaped like `examples/FormBuilder`:

- `package.json` (`istalang: file:../..`), `tsconfig.json`, `vite.config.ts`, `index.html`, `README.md`.
  Same stack as FormBuilder (React 19, Vite, Tailwind 4), same versions: no second answer to a solved
  problem.
- npm scripts replace `build.sh` and `run.mjs`: `build:app` (the two `ista build`s into `build/`, which
  is git-ignored), `scenario` (the scripted run, printing each step), `serve` (the backend), `dev`
  (backend + Vite), `check`, `test`.
- No `.mjs`/`.sh` remain. TypeScript runs under Node's type stripping, as FormBuilder's generator does.
- The host imports istalang only through the package's exports (`istalang/runtime`, `istalang/stdlib`,
  `istalang/live`), never `dist/` paths. An export the host needs and the package lacks (the memory
  store) is added to the root's `exports`.
- Root wiring: `workspaces`, vitest include, biome includes/exceptions, knip, cohesion (`tsm.json`) and
  typecheck cover it as they cover FormBuilder; `architecture.md`'s workspace line names both.

## Layout

```
examples/hosted-app/
  appkit/               the app library, ista (unchanged)
    renderer/           React drawing of the kit's nodes, one view per node type
  leave/                the app, ista (unchanged)
  host/
    wire.ts             the wire contract (below): types only
    drawing.ts          the kit's node types, applyPatch, textOf
    world.ts            deploying a build, extern keys by part, wire sizes
    server/             the backend: core (copies, door, externs) and its HTTP transport
    client/             a browser tab: resume a copy, feed it, pending edits, over a Transport
    web/                the host's page: person picker, pages and inbox, a view drawn by appkit/renderer
  scenario/             the scripted run over an in-process transport, and its slow test
```

Names are binding for contracts (`wire.ts`, `Transport`); file splits inside a folder are the
implementer's. `test/hosted-app.slow.test.ts` moves to `scenario/` (tests sit beside their code);
`test/forms-library/` and the lifetimes fix stay where they are.

## Seams

- **Server core is transport-free.** `createServer(world, build, deps)` gives `post(view, person, body)
  → Reply` and `listen(view, onPush) → unsubscribe`, plus `activate` for host-started calls. Today's
  `door/copies/server` logic moves here as is.
- **`Transport`** = `{ post, listen }` with the server core's signatures. Two implementations: the
  in-process one (the core itself, used by the scenario) and the HTTP one (`client/`'s fetch +
  `EventSource` against `server/http`). The client tab takes a Transport and nothing else of the server.
- **One client.** The scenario's headless browser and the web page drive the same `client/` tab; the
  page adds only a React subscription and timers (the sync debounce) where the scenario calls `settle`
  explicitly.
- **Clock and store are passed in.** The scenario keeps its tick clock and memory stores; the backend
  runs on a wall clock (with the runtime's due wakes driven, so reminders and the yearly schedule fire)
  and a memory store.

## Wire contract (`host/wire.ts`)

Types mirror the ista types they carry (`appkit/views.ista`, `appkit/drawing.ista`); they are converted
once, at this edge, nowhere else.

- **Events to a copy:** `Edit{key, path, value}`, `Fetch`, `Press{path}`, `Answer{cached, value}`,
  `Props{props}`, `Mount`, `Redraw`, `Close`.
- **Report from a copy:** `{ patches: {path, node}[], needs, answers, draft, pressed }`.
- **Post body:** `{ open: true }` or `{ events: Event[] }`.
- **Reply:** open → `{ snapshot, instance, events }`; events → `{ answers, pressed? }`; either may be
  `{ refused: string }`.
- **Push:** `Props` and `Close`, per view, to every copy and listener.

Over HTTP (`server/http`):

- `POST /views/:view` — the one way in, as above. The snapshot travels compressed by the transport
  (`Content-Encoding`), not by the core.
- `GET /views/:view/pushes` — server-sent events of pushes.
- `GET /me` — the person and the views open to them: the app's pages their roles admit, and placed
  views whose `Place` reaches them (their Inbox, or the chat they started).
- The person is chosen in the page (Sara, Ali, Hana, as in the scenario) and sent with each request:
  no auth; the server's role checks stay the authority.

## The page (`host/web/`)

A person picker; a nav of the app's pages and the person's Inbox; the selected view resumed in a tab
and drawn by `appkit/renderer`. Edits patch locally; synced states settle after their debounce; a
query the drawing lacks posts and redraws; presses post and show their outcome; pushes redraw a
followed view; a closed view says so. Styling follows FormBuilder's renderer (Tailwind, same tokens
where they apply).

## What stays true

- `test/hosted-app.slow.test.ts`'s transcript (moved to `scenario/`) is unchanged, line for line.
- A browser reaches no extern but its copy's reports (`client/` refuses the rest).
- `ista check` in both packages and `ista test drawing.test.ista` pass; `test/examples.slow.test.ts`
  still covers them.
