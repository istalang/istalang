---
description: plan for turning the imported hosted-app example into a full TypeScript example (workspace package, Node backend running the workflow, React browser UI) — process, phases, acceptance; read before forking or examining a hosted-app phase
owner: tech-lead
status: active
applies_to: examples/hosted-app
last_verified: 2026-12-18
last_updated: 2026-12-18
tags: [example, hosted-apps, plan]
---

# hosted-app — plan

Target shape: `design.md`.

## Process

One structural phase, then backend and browser in parallel against the wire contract it fixes, then
the lead's e2e QA and a merge review. Reason: P1 is a behaviour-preserving port whose transcript test
already pins behaviour, and it defines the only shared surface (`host/wire.ts`, `Transport`), so P2a and
P2b split cleanly on it.

- **Before P1 (lead):** the uncommitted import is committed on the task branch as found, in two
  commits: the lifetimes fix with its conformance test, then the example (bpms-app removed, hosted-app
  and `test/forms-library/` added). It is then cleaned from the main checkout's working tree.
- **Shared surface:** P1 owns `host/wire.ts`, `host/drawing.ts`, `host/world.ts` and the `Transport`
  type. P2a owns `host/server/http*` and the backend scripts; P2b owns `host/web/`, `appkit/renderer/`,
  `vite.config.ts`, `index.html` and the client's HTTP transport. Contract amendments go to the lead.
- **Interface split:** P2b's page cannot run end to end until P2a merges; P2b tests against the
  in-process transport and skips e2e. The lead runs e2e (own `qa`) after both merge.
- **Examiners:** every phase gets a cold reviewer. QA: skipped on P1 (the transcript test covers its
  behaviour, see P1); P2a and P2b each get QA; the lead's QA covers the merged whole.

## P1 · TypeScript host and workspace package

Port `run.mjs`, `scenario.mjs`, `host/*.mjs` and `build.sh` to TypeScript in the design's layout;
make `examples/hosted-app` a workspace package with its scripts and root wiring (vitest, biome, knip,
cohesion, typecheck, `architecture.md`); split the server core from transport behind `Transport`; one
client tab used by the scenario; imports through package exports only (export the memory store); move
the slow test into `scenario/`. No behaviour change.

Acceptance:
- No `.mjs` or `.sh` under `examples/hosted-app`; `npm run scenario` prints the run as `run.mjs` did.
- The moved slow test passes with its transcript unchanged, line for line.
- Nothing under `examples/hosted-app` imports a `dist/` path.
- `host/client/` bundles for a browser (a Vite build of a module importing it succeeds), proving the
  runtime and the build run in a page before P2 depends on it.
- `npm run verify` green, including cohesion, knip and the example's typecheck.

## P2a · Backend running the workflow

`host/server/http`: `POST /views/:view`, `GET /views/:view/pushes` (SSE), `GET /me`, compressed
snapshots; the server on a wall clock that drives the runtime's due wakes, so Inbox reminders and the
yearly schedule fire; `npm run serve`. The client's HTTP transport for tests lives with P2b, so P2a
tests through raw HTTP.

Acceptance:
- The scenario run over HTTP against a started server (a slow test) gives the in-process transcript,
  posts included, byte figures excluded.
- A placed approval reminds its approver once the server clock passes `remindAfter` (test advances an
  injected clock); the yearly reset runs when the clock passes its date.
- `GET /me` lists exactly the pages a person's roles admit and the placed views reaching them.
- A browser-side refusal stays: an extern other than `_report` reached through a tab fails.

## P2b · Browser UI

`appkit/renderer/` (one React view per kit node type), `host/web/` (person picker, pages and Inbox, a
view resumed in a client tab), the client's HTTP transport, sync debounce, `npm run dev`, styling as
FormBuilder's renderer.

Acceptance:
- Every node type `host/drawing.ts` knows has a renderer view, checked by a test enumerating them.
- Driving the page over the in-process transport (component tests): an edit patches without a post; a
  synced edit posts once after its debounce; a missing query posts and redraws; a press shows its
  outcome; a push redraws a followed view; a closed view says so.
- `npm run build` of the page succeeds; `npm run verify` green.

## After P2a and P2b

Lead merges both, runs e2e QA in a browser over the real backend through the scenario's story (Sara
requests, Ali approves, Hana searches), then the merge review, `architecture.md` and README reconcile,
debts settled.
