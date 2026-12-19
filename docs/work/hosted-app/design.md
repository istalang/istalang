---
description: final shape of the examples package and the hosted-app example — one npm package hosting isolated examples, hosted-app's app contract, snapshot-sync bridge and platform mocks; read before building or examining any hosted-app phase
owner: tech-lead
status: active
applies_to: examples/
last_verified: 2026-12-18
last_updated: 2026-12-19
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

Superseded with §3 by `messaging-design.md`.

## 3. Host, link and contract

Superseded by `messaging-design.md`, which replaces the bridge, the platform seam and the
snapshot sync of P4–P5.

## What stays true

- The scenario's story (Sara requests, Ali approves, days left fall, Hana sees the team, the yearly
  reset runs) holds in process, over HTTP and in the page.
- `ista check` passes in `appkit` and `leave`, and `test/examples.slow.test.ts` really checks them (it
  passes trivially today, finding no root manifest).
- `src/live/browser-bundle.test.ts` is the one browser-bundle check; it covers the entries the client
  imports.
