---
description: hosted-app, an Istalang app (leave requests) run by one small host on a server and in browsers, linked only by messages — read before changing the example's host, appkit, the leave app or the mock platform
owner: hosted-app
status: active
applies_to: examples/hosted-app
last_verified: 2026-12-21
last_updated: 2026-12-21
tags: [example, hosted-app]
---

# hosted-app

A leave-request app written in Istalang, run by one execution host that is the same on the server and
in each person's browser. Its design, and why: `docs/work/hosted-app/messaging-design.md` (archived
under `docs/work/done/` once the task is done).

```
ista/
  contract/   what the host and the platform rely on: registration, messages, the externs, people, tables
  appkit/     the library apps are written with: the app's process, schedules, views, pages, inbox, tables
  leave/      the app: request/ and balances/, by feature
  kitchen/    every uikit component, live: one page per kit group, each component's variants and
              states, its inputs bound to states (kitchen.drawing.slow.test.ts holds it to the whole kit)
  showcase/   the kit in product screens, one folder per domain: purchase/ (the requests, their
              list and the design kit's review screen), overview/, people/, settings/, onboarding/;
              together they draw the whole kit (showcase.drawing.slow.test.ts)
  views-test-app/  appkit's views' tests' app, a second app installed beside leave
  test-app/   the host's tests' app, with no appkit
uikit/        the components, each declared once (`<group>/<name>/`: its zod schema, its generated
              `.ista`, its React view): actions/, inputs/, content/, records/ (Table, List,
              DescriptionList, Timeline, and what their collections share), layout/,
              navigation/; values/ the kit's shared types (tone, size, span, align, icon, option); overlays/ the floating
              frames (popover, dialog); styles/ chysta's tokens, copied, and the kit's size classes;
              kit/ holds the generic ista (component, reactive state, mount, actions and handlers,
              toasts, the screen format), the schema helpers, the generator; `uikit.ista` the
              generated index an app imports the whole kit from (`/lib/uikit/uikit`)
host/         the execution host: executor/, server/ (hono), browser/ (fetch, localStorage), build/
platform/     mocks of a platform: installation/ (people, tables), slots/ (listing and starting),
              web/ (the page: shell/ its frame, a sidebar, the theme toggle (chysta's dark theme) and
              the stage, a card over a backdrop that changes with the page; the chat; toasts)
scenario/     the leave story and several apps installed, in process and over HTTP
```

- **An app is one process on the server** (its build's `init`, appkit's `run`), which registers its
  pages, services and roles with the platform and spawns, by reference, a page's process when a
  person opens it, a service's when started, a schedule's run when due. Several apps install at once.
- **Processes run on the server, views in browsers.** A view is an instance its process spawns,
  which moves to its person's browsers at its first commit; the two talk only by messages, and a view reaches the server only
  through its process, which runs what the view calls or queries if it was listed as served. A
  view's handlers run as tasks of its instance, and a modal it opens is a view of its own beside it
  in the browser, reaching the process only through the view.
- **The host checks identity only**: a message from a browser comes from a view of the session's
  person, to that view's process, stamped with the person. Roles are checked in ista; the platform
  reads the roles an app registers only to filter what it lists.
- **A view's state is the browser's** (`localStorage`), so a half-filled form survives a reload. The
  backend keeps everything in memory: persistence across its restart is out of scope.
- **Where a state is made and read is the compiler's to check**: a view's setup provides the
  context `view` as a `ReactiveSetup`, a computed, a drawing and a handler as a `ReactiveRunner`
  (`/std/reactives`), so a state made in a computed or read in a setup is a compile error (§6.1).
  A view's setup also provides its queries (`asking`, uikit `kit/queries.ista`): the two make the
  kit's `ViewSetup`. A view function and a setup helper write no clause: each takes the contexts its
  calls need (§6.1), and a lambda given to `computed`, `runs` or a children block takes its context
  from where it goes. A clause is written only where a call alone can't tell: a function calling a
  function value, and a handler named inside a setup.

## Running it

- `npm run hosted-app:prepare` builds each installed app (`INSTALLED`, platform/installation) into
  `build/<app>/`, which the backend loads and the page bundles; `npm run dev` (examples/) runs it,
  the backend mounted at `/hosted-app/api`.
- `npm run hosted-app:check` and `npm run hosted-app:test` check and test the ista packages.
- `npm run hosted-app:generate` writes each component's `.ista` from its schema, with the schema's
  help as the comments the LSP shows (`uikit/kit/codegen/doc-comments.ts`), and the index
  (uikit/kit/codegen/generate.ts); `uikit/kit/codegen/generate.test.ts` fails when a committed one differs.
- The story's tests: `scenario/leave.slow.test.ts` (in process and over HTTP),
  `scenario/apps.slow.test.ts` (two apps installed) and `platform/web/app.slow.test.tsx` (the page
  under happy-dom).
