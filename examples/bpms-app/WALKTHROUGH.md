---
description: walkthrough of the bpms-app example — a leave-request app wired in one typed `App` value, run by a BPMS host over the `bpms` library — what runs where, what the host stores at each step, and which host API each step uses (activations, start keys, the build's interface; proposal 26); read before changing the example or designing a host for apps written in Istalang
owner: tech-lead
status: active
applies_to: examples/bpms-app
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [example, bpms, host, forms, inbox, contexts]
---

# bpms-app walkthrough: leave request

A BPMS host runs apps written in Istalang: forms people fill, cases that wait on people for days, tables, pages and
schedules. This example is one such app, `leave/`, written against a stub host library, `bpms/`, mounted at
`/lib/bpms`. The forms runtime is FormBuilder's, linked from `../FormBuilder` at `/lib/forms`. The app's manifest
symlinks `bpms`'s copy of it to its own (§13.2), so both see one copy.

`cd leave && ista check` and `cd bpms && ista check` are clean, and `cd bpms && ista test` runs the library's
suites. `test/bpms-app.test.ts` builds the app with its interface and drives the leave request through activations
against a stub host, as the steps below say. The host API it uses is
[proposal 26](../../docs/proposals/done/26-hosted-apps.md)'s.

## 0. Flow map

**One value wires the whole app.** `leave/app.ista` declares `const app = App: …`, and reading it top to bottom
shows the whole app. The host reads that value and nothing else to find the app's functions.

| Wiring in `app.ista` | Who may use it | The host does | Runs |
|---|---|---|---|
| `services.requestLeave.form` | the service's `who` | runs it in the browser with `Serve(draft)`, then on the server with `Check(value)` | `request.request` (live) |
| `services.requestLeave.start` | — | calls it in a **new context**, the case (§17.1), with `create` | `process.run` (ista) |
| `forms.approve` | the ask's audience | runs it for an item the case filed with `inbox.ask(to, app.forms.approve, …)` | `approve.approve` (live) |
| (library) `inbox.deliver` | — | calls it in the case's context with a checked answer | wakes the ask (ista) |
| `messages.cancel` | `Starter` | calls it in the case's context | `process.cancel` (ista) |
| `actions.adjust` | `Roles(["hr"])` | calls it in a context of its own, returns its result | `adjust.adjust` (ista) |
| `pages.myBalance` | `Roles(["employees"])` | runs it on the server, draws the tree | `myBalance.myBalance` (live) |
| `schedules.yearlyReset` | — | calls it in a context per occurrence of `cron` | `yearlyReset.yearlyReset` (ista) |

**How the host finds each function.** `ista build app.ista --interface leave.json --const app --const
/lib/bpms/inbox.door` writes, beside the module, the program's interface: `/pkg/app.app` and the library's door
(`inbox.deliver`) as JSON (§17.4), each function in them written as its start key (§17.3), the externs the
program holds with their types, and every start with its JSON Schemas. The constants' functions are the build's
starts, so it needs no `main`. Every wiring names a top-level function, which is a compile-time value (§5.1) with
a key of its own; a lambda there has none, and the build refuses to export it. The host starts or calls each
function by that key.

**What install does:**
- binds the slots, which are typed externs: `extern approvers: Role` (roles.ista), `extern settings: LeaveSettings`
  (settings.ista), and `extern balances: Table<Balance>` (balances.ista), its schema read from `Balance`;
- checks each `who` role name against a `Role` extern the interface lists;
- records which `/lib/bpms` externs the program reaches, for an admin to approve.

**Rules it follows:**
- Gates are fixed values in the `App` value, never functions.
- App code acts as its installation. The person arrives as data (`Viewer`, `by`), never as authority.
- Server-side checks run the form as a live run, before a case starts or resumes.
- Everything that reaches a running case is a stdlib `Inbox` (§15.3) in a context constant (§7.1), filled by a call
  into the case's context.
- Every data operation is awaited.
- Waits carry `@Waypoint`.

| File | Holds |
|---|---|
| `leave/app.ista` | **the wiring** |
| `leave/roles.ista`, `settings.ista`, `balances.ista` | slots: roles, settings, the table |
| `leave/request.ista` | the start form, with a server-only check (days left) |
| `leave/approve.ista` | the task form: the decision (`"approve" \| "reject"`) and a comment |
| `leave/process.ista` | the case: `run`, `cancel`, `ista const cancels: Inbox<Cancel>` |
| `leave/adjust.ista`, `my-balance.ista`, `yearly-reset.ista` | the action, the page, the schedule |
| `bpms/app.ista` | `App` and the wiring types `Form`, `Service`, `Message`, `Action`, `Page`, `Schedule`, `Who` |
| `bpms/forms.ista`, `inbox.ista`, `data.ista`, `lookup.ista`, `cases.ista`, `notify.ista`, `people.ista`, `ui.ista` | the host library |

## 1. The `App` value

- **Typed per wiring, inferred.** `App<Forms, Services, Messages, Actions, Pages, Schedules>` takes each section as a
  struct of named wirings, typed by the functions they forward to, with no type arguments written.
  - A service's form must give the data its `start` takes: a `start` whose data parameter differs from the
    form's data is error 5001.
  - `ask(to, app.forms.approve, params)` returns `Answer<approve.Decision>`.
- **Gates are fixed values:** `who: Who` is `Everyone`, `Roles([...])` or `Starter`, an enum constructor (§5.1).
  - A role is named by a string, since an extern constant isn't compile-time. The build checks each name.
  - Business rules stay in code: the days-left check in the form, `args.left < 0` in the action.
- **What the value holds:** literals, enum constructors, struct literals and named top-level functions, each a
  compile-time value (§5.1).

## 2. Deploy

1. `ista check` passes. The lock pins `/lib/bpms` (§13.2).
2. **The program interface** (`--interface`, `--const app`, `--const /lib/bpms/inbox.door`) gives:
   - `/pkg/app.app` as JSON, each function as its start key;
   - the JSON Schemas of each start's parameters and result;
   - every extern the program holds, with its key and type;
   - the externs each start reaches;
   - each mount's package and version.
3. **Checks:**
   - each `who` names a `Role` extern;
   - no extern `fn` is declared outside `/lib/bpms`;
   - every extern constant is a slot type or plain data (a setting).
4. **Bundles.** The live functions build to one module with `--release`; it imports `istalang/live`, which a
   host's bundler shares between releases. No `main` is needed: the build names its starts. The ista functions
   are called in contexts.
5. **The release** holds the source, the durable definition, the bundle and a manifest derived from `app`:

```json
{
  "title": "Leave",
  "forms":    {"approve": {"title": "Approve leave", "run": "/pkg/approve.approve(/pkg/approve.Params, …)"}},
  "services": {"requestLeave": {"title": "Request leave", "who": {"_type": "Roles", "names": ["employees"]},
               "form": {"title": "Request leave", "run": "/pkg/request.request(Unit, …)"},
               "start": "/pkg/process.run(/lib/bpms/people.Viewer, …)"}},
  "messages": {"cancel": {"title": "Cancel the request", "who": {"_type": "Starter"}, "run": "/pkg/process.cancel(/lib/bpms/people.Viewer, String)"}},
  "actions":  {"adjust": {"title": "Set days left", "who": {"_type": "Roles", "names": ["hr"]}, "run": "/pkg/adjust.adjust(/lib/bpms/people.Viewer, /pkg/adjust.Adjust)"}},
  "pages":    {"myBalance": {"title": "My days left", "who": {"_type": "Roles", "names": ["employees"]}, "view": "/pkg/my-balance.myBalance(/lib/bpms/people.Viewer)"}},
  "schedules": {"yearlyReset": {"cron": "0 0 21 3 *", "run": "/pkg/yearly-reset.yearlyReset(/std/time.Time)"}},
  "slots": {"/pkg/roles.approvers": "Role", "/pkg/settings.settings": "setting", "/pkg/balances.balances": "table"}
}
```

## 3. The services list

The host lists the services whose `who` the person meets, by joining the manifest's role names with the
installation's role bindings. No app code runs.

## 4. Opening and submitting the start form

1. **The browser** imports the bundle and starts the service's `form.run` with `(null, viewer, Serve(draft))`.
   - FormBuilder's `serve()` draws trees and takes events through its `show` and `nextEvent` externs. A valid submit
     returns `Submitted(value)`.
   - The browser binds only those two externs. The `Check` branch would reach `/lib/bpms/_store`, unbound there, so
     no data is reachable from the browser.
2. **The host** checks `who`.
3. **The server** runs the same function with `Check(value)`, as a live run outside any case (§17.3). The form's
   own checks run, then `daysLeft` reads the table through `lookup`, committing nothing.
   - `Invalid(problems)` returns errors keyed by node, and nothing is stored.
   - `Valid(data)` goes to §5.

## 5. The case starts

The host activates the context named by the submit's key with a call of `start(viewer, data)` that may make it
(`activate(key, {call: {id, start, arguments, create: true}})`, §17.3). A double submit calls it there again; every
call starts a new invocation (§17.1), so `process.run` asks `cases.begins()` first, a context constant that commits
with the first start, and a second start ends at once with `"started already"`. `process.run` records a stage (a
plain extern call in its segment, which carries an effect key, §14) and calls `ask` without awaiting it (§6.1).

## 6. `inbox.ask`: what is written

`ask` (`bpms/inbox.ista`) is built the way `/std/runtime` builds `delegate`:

1. `key = random.uuid()`. A re-run segment draws the same key (§19.2).
2. `answers = Inbox.create<Json>()` is kept in the context constant `_open` under `key`, and an `onExit` forgets it
   (§16).
3. `_file(key, to, runtime.keyOf(form.run), params, title, due)` files the item under the form's start key and
   returns `_Item`, a disposable host value (§17.2).
4. `await answers.receive()`. Back in `process.run`, `_decided` sets `time.delay(settings.remindAfter)` and reaches
   `@Waypoint{"approval"} … await select`, which commits (§14). The activation ends: everything is waiting.

The activation's commit holds the snapshot and the timer; the stage and the filed item reached the host as extern
calls of that segment, each with its effect key, so a segment run again repeats them under the same keys. The host's ask record holds:
- the case's context key;
- `key`;
- the release;
- `form` = `/pkg/approve.approve(…)`, the key the interface lists for `app.forms.approve.run`;
- `params` as JSON;
- the audience;
- `title`, `due` and state.

The item a person sees refers to that record only. While the case waits, the host shows its waypoint (`approval`,
or `job` while a data job is out) to operators.

## 7. The approver answers

1. **Open:** the host starts `form` with `(params, viewer, Serve(draft))` from the ask record.
2. **Submit:** the host checks the audience, then runs `form` with `Check(value)` on the server. `Invalid` returns
   errors.
3. **Deliver:** the host activates the case's context with a call of `inbox.deliver(key, Answer{by, at, data})`,
   which may not make it.
   - Segments of one context run one at a time, so the first delivery takes the ask and returns `true`. A later one
     returns `false`: first answer wins.
4. **Resume:**
   - `ask` returns `Answer<Decision>`, and releasing `_Item` lets the host close the item (§16).
   - `_decided` returns `Answered(decision)`.
   - On approve, `data.update(...)` runs as a `runtime.delegate` job (§14) within the activation. A job's extern
     calls carry no effect key, so its `random.uuid()` op key, drawn in the segment (§19.2), lets the host apply a
     job that runs twice once.
   - The stage is set, and `run`'s result reaches the host as the answer to the start's call, in this activation's
     `answers`.
5. **Reminder:** the host activates the case when its timer is due; the timer case sends a notice and sets a new
   timer. The `approval` future keeps its
   place (§15.4).
6. **Cancel:** the host checks `who: Starter` and calls `cancel(by, reason)` in the case's context. It sends into
   `ista const cancels`. `_decided` returns `Outcome.Cancelled(cancel)`. Letting go of `approval` disposes the ask
   call (§16), which withdraws the item, and a late answer gets `false`.

## 8. Action, page, schedule

- **Action:** the host checks `who`, then calls `adjust(by, args)` in a context of its own. The call answers
  `returned` with what `adjust` returns (`Ok`, or `Err` for a negative count), or `panicked` on a panic (§17.1).
- **Page:** the host checks `who`, then runs `myBalance(viewer)` on the server as a live run. It returns a `ui.Node`
  tree the host draws, so no page code runs in the browser.
- **Schedule:** at each `cron` occurrence, the host calls `yearlyReset(at)` in a context keyed by the occurrence; a
  duplicate wake calls it there again, and `cases.begins()` ends it at once.

## 9. Status

A person asking "where is my request?" is answered from what the case published:
- its stage and facts (`cases.stage`);
- its open asks;
- its waypoint;
- its outcome.

A snapshot is never read.
