---
description: plan for the examples package and hosted-app (package, TS host, backend, page, bridge apart from platform, app contract and snapshot sync) — process, phases, acceptance; read before forking or examining a hosted-app phase
owner: tech-lead
status: active
applies_to: examples/
last_verified: 2026-12-18
last_updated: 2026-12-18
tags: [example, hosted-apps, plan]
---

# hosted-app — plan

Target shape: `design.md`. Research: `research/`.

## Process

Two sequential structural phases, then backend and page in parallel on the Transport, then the lead's
e2e QA and a merge review. Reason: P1 (the package) and P2 (the port) set the shapes every later line
builds on and both touch root wiring, so they run in order; P3a and P3b meet only at `Transport`,
which P2 fixes.

- **Before P1 (lead, done):** what was uncommitted on main (bpms-app removed, `hosted-app`,
  `test/forms-library/`, their test edits) is committed on the task branch as found and cleaned from
  main's tree. `requirement.md` is now `hosted-app/istalang-wishlist.md`: Istalang features the example
  would use, not planned work; a phase meeting a new such need appends it there.
- **Ownership:** P2 owns `host/wire.ts` and `world.ts`. P3a owns `host/http/` (both ends of HTTP),
  the core's duties and `hosted-app/server.ts`; P3b owns `host/web/`, `appkit/renderer/`'s React
  views and `hosted-app/index.html`. P1 owns every hosting file at `examples/`'s top. Contract amendments go to the lead.
- **Interface split:** P3b tests against the in-process Transport and skips e2e; the lead runs e2e
  (own `qa`, in a browser) after both merge.
- **Examiners:** a cold reviewer on every phase and the merge. QA skipped on P1 and P2, where existing
  tests pin behaviour (named in each); P3a and P3b get QA.

## P1 · One examples package

`examples/` becomes the root's one workspace package (design §1): shared package.json, tsconfig, one
multi-page Vite config, the landing page, `start` as `vite preview` mounting the backends as dev does, the example conventions (`index.html`, optional
`server.ts` mounted at `/<folder>/api/`, optional `<folder>:prepare`), README; FormBuilder moved under it
and served at `/FormBuilder/`; root wiring (workspaces,
vitest, biome, knip, cohesion, typecheck, dependency rules) pointed at `examples/`; the cross-example
import rule; `test/examples.slow.test.ts` skipping `node_modules` among example folders; tests and scripts that hard-code FormBuilder's folder or scripts updated; AGENTS.md and
architecture.md say it. hosted-app is not touched.

QA skipped: FormBuilder's own tests pin it (`src/sample.slow.test.ts`, `src/styling.test.ts`,
`form-builder/generator/generate.slow.test.ts`, `test/examples.slow.test.ts`, golden).

Acceptance:
- One `package.json` under `examples/`; root `workspaces` is `["examples"]`; one `npm install`.
- `npm run dev` opens a landing page listing the examples, derived from the folders (a test adds a
  fixture folder and sees it listed, mounted and prepared); FormBuilder works from it as its own app did.
- `npm run build` then `npm run start` serves the same, built; `form-builder:generate` behaves as before.
- An import from one example's folder into another's fails lint.
- Typecheck, cohesion and knip cover `examples/` (FormBuilder's generator included).
- `npm run verify` green.

## P2 · hosted-app in TypeScript

Port `run.mjs`, `scenario.mjs`, `host/*.mjs` and `build.sh` to TypeScript in design §2's layout, with
`hosted-app:*` scripts. Introduces: the transport-free core and `Transport` with `me`; the people
directory and `PersonId` on the wire; clock and id source passed in; counting moved into the
scenario's Transport wrapper; typed press outcomes; `appkit`'s ista functions for `Who` and
`Audience` (When/Remind times come in P3a); the node union and `applyPatch`/`textOf` in
`appkit/renderer/`; `browser-bundle.test.ts` covering the client's entries; the slow test moved to
`scenario/`; `examples.slow.test.ts` really checking `appkit` and `leave`.

QA skipped: the scenario's transcript test pins the behaviour of everything ported.

Acceptance:
- No `.mjs` or `.sh` in `hosted-app`; nothing imports a `dist/` path.
- The scenario's transcript unchanged line for line; `npm run hosted-app:scenario` prints it.
- `me` over the core lists exactly the pages a person's roles admit and the placed views reaching
  them, To do apart from Following, and the chat views (tests per role and per `Audience` kind,
  `TurnsIn` taking turns across placements).
- No TS decides who is admitted or reached (only `appkit`'s ista functions).
- `npm run verify` green.

## P3a · Backend running the workflow

`host/http/` both ends (design §2, HTTP mapping); the core's duties on the clock: reminders as
notices in `me`, schedule occurrences started; `appkit`'s ista `When`/`Remind` time functions;
`hosted-app/server.ts` (mounted by the hosting at `/hosted-app/api/`).

Acceptance:
- The scenario over HTTP against a server started in the test (the scenario given the core for its
  inspections and the HTTP Transport for traffic) gives the in-process transcript, posts included.
- With an injected clock: a waiting approval yields a reminder notice for its audience at
  `placed + after` and every `every` after; the yearly reset starts once when the clock passes
  Mar 21; neither fires early.
- An unknown person is a 404; a refused open is a 200 `Refused`.

## P3b · Browser page

`appkit/renderer/` React views (a typed table over the node union), `host/web/` (picker, pages,
Inbox, notices, a view in a tab), sync debounce, `index.html` (so the landing page lists it). Styling
its own.

Acceptance:
- A node type with no view fails to compile.
- Component tests over the in-process Transport: an edit patches with no post; a synced edit posts
  once after its debounce; a missing query posts and redraws; a press shows its typed outcome; a push
  redraws a followed view; a closed view says so; the nav shows `me`.
- `npm run build` builds it with every example; `npm run verify` green.

## After P3a and P3b

Lead merges both, runs e2e QA in a browser from the landing page (`npm run dev`, then `build`/`start`)
over the real backend through the scenario's story (Sara
requests, Ali approves, Hana searches, a reminder shows), merge review, reconciles `architecture.md`,
READMEs and `docs/reuse/`, settles debts.

## P4 · Bridge apart from platform mocks

Added after the e2e, at the human's request: the host held app-framework concepts in TypeScript and
mixed what an integration keeps with what a platform provides. One phase in the task's worktree,
structural first (the split, the seam, the shrink), then the two page defects the e2e found, each in
its own commit. Reviewer yes; QA no: the transcript and the page tests pin behaviour, and the lead
reruns the browser story after.

Builds design §3.

Acceptance:
- `bridge/` and `platform/` as design §3; `host/` and `appkit/renderer/` are gone; dependency-cruiser
  fails a `bridge/` import of `platform/`.
- `bridge/` counts at most 1,000 lines by the design's measure (amended from 900: below it only by dropping the post-settles-after-its-pushes guarantee); `platform/` holds no case the story
  doesn't reach.
- The scenario's transcript is unchanged line for line, in-process and over HTTP; the hosted-app tests
  and `examples/build.slow.test.ts` pass.
- A closed view draws inert (no working buttons or inputs); a person in a drawing reads by the
  profile's name, not its id. Each has a test.

## Snapshot sync (P5)

Added at the human's request: the bridge re-implemented by hand, in TS events, what the runtime
already does by persisting an instance. Builds `sync-design.md`. One phase, in the task's worktree, its
first commit structural (the contract package carved out of appkit), the rest behavioural: the
contract is the new protocol, so it can't be split off without behaviour change. Reviewer yes; QA
yes; the lead reruns the browser story after, then a merge review.

Plan review (zamane) decided by the human: views are passive and run only in the browser; one
document per (view, person); one door for every input, respond and close being ista's; calls ride in
the patch post; a stale post returns the document; stable snapshot ids dropped until a
measurement asks for it. Re-review (zamane) decided by the human: results in the accepted reply;
one `open(view, person)`; `update` carries props, closing is props; `deliver` reaches only
server-run contexts shown to the person; a stale tab adopts and drops, no replay.

Order inside the phase: the contract package (structural commit), then an in-process passive view
proved first (restore, door, snapshot diff measured), before HTTP and the platform build on it.

Decided mid-phase by the human (the bridge measured 972 lines against 400): opening is one path for
pages and placed views, as designed; the host-wide push sequence goes; `contract.ts` loses only what
is removable outright, never a type moved to the platform (the contract's types are the API any
platform implements). The budget is judged after the review.

## P5 · App contract and snapshot-sync bridge

The app contract (`sync-design.md`) becomes its own ista package that appkit and leave import; appkit's
views become passive (door returns the drawing; serve loop, `Event`, `_report`, `_began`, the ista
drawing diff and `Hidden` go); `bridge/` becomes `sync/`, `mirror/` and `http/`; platform mocks adapt
to the new seam.

Acceptance:
- The contract package holds `App` and its slots, the component format, the door and its input, and
  every host extern, each documented; no implementation an app must replace.
- No host TS file names a type, key or word that isn't the contract's.
- A second app built on a stub library over the contract (one page, one action, one view) runs on
  the unchanged host.
- `bridge/` size is measured and reported, not a gate (400 → 950 → 1,064 → dropped; decisions.md); `sync/` imports nothing of Istalang but its JSON codec; the server runs no
  view.
- A tab's edits run locally with no post until a door call commits; the patch then posts once and
  the view's other tabs receive it.
- A call's result reaches the view through the accepted reply (Hana's search draws its rows).
- A patch on a stale base is refused with the document; the stale tab adopts it and its dropped
  press runs no action (test with two tabs).
- A forged `calls` list gets nothing done: a slot whose `who` refuses the session's person, a
  `deliver` to a view instance, a `deliver` to another person's context (test).
- A snapshot holding an integer beyond 2^53 round-trips through diff and apply (property test).
- architecture.md describes the contract, the wire and that the server runs no view; the banner of
  `src/live/browser-bundle.test.ts` names the real paths.
- The story holds in-process and over HTTP; the transcript is re-baselined once; the lead reruns it
  in a browser.
