---
description: layout and scripts of the FormBuilder example — read before adding a form, moving a file, or taking form-builder/ into another package
owner: tech-lead
status: active
applies_to: examples/FormBuilder
last_verified: 2026-12-18
last_updated: 2026-12-18
tags: [form-builder, example]
---

# FormBuilder

One example of the examples package (`../README.md`), which hosts its page at `/FormBuilder/`, and
one Istalang package (`package.ista`, so `/pkg/` is this folder, wherever an `ista` command runs in
it). It has two parts:

- `form-builder/` is the library another package takes. Nothing in it imports from `src/`.
  - `docs/`: the spec (`form-builder-spec.md`), and how far Istalang carries it (`ista-alignment.md`).
  - `schema/`: the form JSON's TypeScript types, with their type tests.
  - `generator/`: a form's JSON to its Istalang module.
  - `computed/`: the derived-values graph.
  - `forms/`: the runtime.
  - `renderer/`: a React frontend for any served form (`serveForm` starts a built form's browser
    function, `FormView` draws its trees), styled with Tailwind, animated with `motion`, with
    `lucide-react` icons, and a markdown layout rendered by `react-markdown`.
- `src/` is the example app, which serves each sample form with the renderer.
  - `forms/<form>/`: a form's JSON, its generated module, logic, suites, demo and demo host, and
    the app's start of it (`<form>.app.ts`). It also holds whatever only that form uses, with its
    mocks.
  - `sources/`: the sources both forms import, and their mocks, which the app and the demos'
    hosts share.

A form's generated module sits beside its JSON, and imports the library by module path: under
`/pkg/form-builder` here, or under the mount a package gives it (`generate.ts <form>.json --library
/lib/forms/form-builder` where a package mounts FormBuilder at `/lib/forms`). Host extern keys follow module paths (`/pkg/form-builder/forms/form.show(…)`).

## Scripts

Its scripts are the examples package's, named `FormBuilder:<script>`, and run from anywhere in it.
They run the toolchain from the root's `dist`: build it (`npm run build` at the root) before
`npm install`, which links the `ista` bin only once its file exists.

- `npm run FormBuilder:generate` regenerates every `*.gen.ista`.
- `npm run FormBuilder:check` and `npm run FormBuilder:test` run `ista check` and `ista test`.
- `npm run FormBuilder:prepare` builds each sample form, from its demo, to `build/<form>.live.js`
  with the demo's `served` as the one start (the form's browser function with the demo's params
  and user). The package's `dev` and `build` run it first, then serve or bundle every example.
- The package's `typecheck` checks the renderer, the generator and the app.

## The renderer's styles

The renderer styles itself with Tailwind (v4) utilities. A consumer runs Tailwind and imports the
renderer's `renderer.css` after it (as `src/app.css` does): that file holds the renderer's theme
and has Tailwind scan the renderer's components.

- Rebranding is setting the `--fb-*` variables (accent, ink, surface, radius, shadow…) in the
  consumer's own CSS; the components hold no colors of their own. Set each one for `.dark` too
  (as `src/app.css` does): an unlayered `:root` value beats the renderer's layered dark one, so a
  variable set on `:root` alone keeps its light value in dark mode.
- Dark mode is a `.dark` class on an ancestor, which the consumer sets (here, the app's toggle).
- Fonts are the consumer's; reduced motion turns the renderer's animations off.

A browser runs a built form through `istalang/live`, which needs Node's `buffer` and `util`
shimmed: `vite.config.ts` aliases their browser ports.

The root's `test/examples/form-builder.slow.test.ts` runs the checks, suites, generation and typecheck, plus the
schema's `tsc` and both demos. The renderer's and the app's tests (`*.test.ts`) sit beside their
code, and the root's vitest runs them as its own.
