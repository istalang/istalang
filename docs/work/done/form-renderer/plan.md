---
description: plan for reorganizing examples/FormBuilder into a reusable library plus example app and adding a simple React form renderer — process, phases, acceptance; read before forking or examining a form-renderer phase
owner: tech-lead
status: active
applies_to: examples/FormBuilder
last_verified: 2026-12-12
last_updated: 2026-12-12
tags: [plan, form-builder, react]
---

# Form renderer: plan

Final state: `design.md`.

## Process

There are two sequential phases, each an implementer fork in the task's worktree. *Why:* P1 is
purely structural and P2 purely behavioural, and P2 builds on P1's paths. They are too small to
split further.

- P1: a reviewer. QA is skipped: `test/examples.test.ts` already exercises everything P1 moves
  (`ista check` and `ista test`, schema `tsc`, generator output, both demos).
- P2: a reviewer, and a QA that drives the app in a browser.
- The merge review is skipped: the two phase reviews together see the whole diff.

## P1 · Reorganize into library and app

Move everything into the `design.md` layout. Add FormBuilder's `package.json` as a root workspace
depending on `istalang`. Make the generator derive the library's import paths, and update the extern
keys, the root test, biome and knip. No behaviour changes.

Acceptance:
- The tree matches `design.md § Layout`, and nothing under `form-builder/` imports `src/`.
- `npm run verify` passes, with `test/examples.test.ts` running all of its checks at the new paths.
- Generated `.gen.ista` files equal the generator's output, and their library imports are relative
  paths to `form-builder/`.

## P2 · React renderer

Add the generic renderer to `form-builder/renderer/` and the example app to `src/`, following
`design.md § Renderer`. Correct spec §3 (main thread, not a Worker).

Acceptance:
- `npm run dev` in FormBuilder serves the app, and the order form renders with every node it shows.
- In a browser, filling the order form makes each edit re-render, and an invalid Submit shows the
  errors. A valid Submit shows the same value `order-demo` serves.
- The supplier form renders and reaches a valid submit, with its Mount drawn as the placeholder.
- The demo hosts and the app share one set of source mocks.
- `npm run verify` passes.
