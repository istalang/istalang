---
description: how the examples package hosts every example (one npm package, one Vite server, a landing page) and the conventions that make a folder an example — read before adding an example, a page, a backend or a build step to one
owner: tech-lead
status: active
applies_to: examples/
last_verified: 2026-12-18
last_updated: 2026-12-18
tags: [examples, hosting, vite]
---

# Examples

One npm package (the root's one workspace) hosting every example. `npm run dev` here, or
`npm run examples` at the root, serves a landing page listing them; each opens at `/<folder>/`.
`npm run build` builds them all into `dist/`, and `npm run start` serves that build.

Build the toolchain first (`npm run build` at the root), then `npm install`: the `ista` bin the
examples' scripts call links only once its file exists.

## What examples share, and what they don't

They share hosting only: the npm dependencies (one version each), `tsconfig.json`, the Vite config
with the browser shims `istalang/live` needs, and the root's typecheck, lint, cohesion, knip and test
wiring. Each keeps its own Istalang packages, runtime glue, renderer, styling and design. An import
from one example's folder into another's fails lint (`.dependency-cruiser.mjs`); each page is its
own document, so no stylesheet or global state crosses either.

## Adding an example

A top-level folder is an example (`examples.ts`; hidden folders, `node_modules` and `dist` aside).
Nothing lists them: the conventions below are all there is.

- **A page:** an `index.html` at its top, titled by its `<title>`, its scripts and styles referenced
  relatively. Its CSS scans only its own folder: `@import "tailwindcss" source("<path to the
  folder>");`.
- **A backend:** a `server.ts` exporting `startBackend()`, which returns a request handler; it is
  mounted at `/<folder>/api/` in the dev server and in `start` alike (`vite.config.ts`). Node loads it
  by stripping types: relative imports carry `.ts`, and only erasable syntax.
- **Scripts:** in this package's `package.json`, named `<folder>:<script>`. A `<folder>:prepare`
  script (a build of what the page imports, such as `ista build`) runs before `dev` and `build`.
- **Istalang packages:** a `package.ista` at the folder's top, or in its direct sub-folders; every
  test module in them runs in the root's suite (`test/examples.slow.test.ts`).
- **Tests:** `*.test.ts` beside the code, in the root's suite like any other.
