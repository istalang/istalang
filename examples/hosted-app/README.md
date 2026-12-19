---
description: hosted-app, an Istalang app (leave requests) run by one small host on a server and in browsers, linked only by messages — read before changing the example's host, appkit, the leave app or the mock platform
owner: hosted-app
status: active
applies_to: examples/hosted-app
last_verified: 2026-12-19
last_updated: 2026-12-19
tags: [example, hosted-app]
---

# hosted-app

A leave-request app written in Istalang, run by one execution host that is the same on the server and
in each person's browser. Its design, and why: `docs/work/hosted-app/messaging-design.md` (archived
under `docs/work/done/` once the task is done).

```
ista/
  contract/   what the host and the platform rely on: App, messages, the screen format, the externs
  appkit/     the library apps are written with: reactive state, components, views, pages, inbox, tables
  leave/      the app: request/ and balances/, by feature
  test-app/   the host's tests' app, with no appkit
host/         the execution host: executor/, server/ (hono), browser/ (fetch, localStorage), build/
platform/     mocks of a platform: installation/ (people, tables), slots/ (listing and starting),
              components/ (the screen format as React), web/ (the page)
scenario/     the leave story, run in process and over HTTP
```

- **Processes run on the server, views in browsers.** A page, a service or a schedule's run is a
  context on the server. A view is an instance its process spawns, which moves to its person's
  browsers at its first commit; the two talk only by messages, and a view reaches the server only
  through its process, which runs what the view calls or queries if it was listed as served.
- **The host checks identity only**: a message from a browser comes from a view of the session's
  person, to that view's process, stamped with the person. Roles are checked in ista; the platform
  reads `who` only to filter what it lists.
- **A view's state is the browser's** (`localStorage`), so a half-filled form survives a reload.

## Running it

- `npm run hosted-app:prepare` builds `ista/leave` into `build/`, which the backend loads and the page
  bundles; `npm run dev` (examples/) runs it, the backend mounted at `/hosted-app/api`.
- `npm run hosted-app:check` and `npm run hosted-app:test` check and test the ista packages.
- The story's tests: `scenario/leave.slow.test.ts` (in process and over HTTP) and
  `platform/web/app.slow.test.tsx` (the page under happy-dom).
