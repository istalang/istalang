---
description: layout and scripts of the FormBuilder example — read before adding a form, moving a file, or taking form-builder/ into another package
owner: tech-lead
status: active
applies_to: examples/FormBuilder
last_verified: 2026-12-12
last_updated: 2026-12-12
tags: [form-builder, example]
---

# FormBuilder

One Node package and one Istalang package (`package.ista`, so `/pkg/` is this folder, wherever an
`ista` command runs in it). It has two parts:

- `form-builder/` is the library another package takes. Nothing in it imports from `src/`.
  - `docs/`: the spec (`form-builder-spec.md`), and how far Istalang carries it (`ista-alignment.md`).
  - `schema/`: the form JSON's TypeScript types, with their type tests.
  - `generator/`: a form's JSON to its Istalang module.
  - `computed/`: the derived-values graph.
  - `forms/`: the runtime.
  - `renderer/`: a React frontend for any served form (`serveForm` starts a built form's browser
    function, `FormView` draws its trees).
- `src/` is the example app, which serves each sample form with the renderer.
  - `forms/<form>/`: a form's JSON, its generated module, logic, suites, demo and demo host, and
    the app's start of it (`<form>.app.ts`). It also holds whatever only that form uses, with its
    mocks.
  - `sources/`: the sources both forms import, and their mocks, which the app and the demos'
    hosts share.

A form's generated module sits beside its JSON, and the generator derives its imports of the
library from that place. Host extern keys follow module paths (`/pkg/form-builder/forms/form.show(…)`).

## Scripts

The scripts run the toolchain from the root's `dist`. Build it (`npm run build` at the root) before
`npm install`, which links the `ista` bin only once its file exists.

- `npm run generate` regenerates every `*.gen.ista`.
- `npm run check` and `npm test` run `ista check` and `ista test`.
- `npm run build:forms` builds each sample form, from its demo, to `build/<form>.live.js` with the
  demo's `served` as the one start (the form's browser function with the demo's params and user); `npm run dev` and `npm run build` build them first, then
  serve or bundle the app (Vite).
- `npm run typecheck` checks the renderer and the app.

A browser runs a built form through `istalang/live`, which needs Node's `buffer` and `util`
shimmed: `vite.config.ts` aliases their browser ports.

The root's `test/examples.test.ts` runs the checks, suites, generation and typecheck, plus the
schema's `tsc` and both demos. The renderer's and the app's tests (`*.test.ts`) sit beside their
code, and the root's vitest runs them as its own.
