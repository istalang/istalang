---
description: proposal 26 of docs/proposals, requirements only — what a host running apps written in Istalang (a BPMS: forms, cases waiting on people, tables, pages, schedules) needs from the language, runtime and toolchain, as shown by examples/bpms-app; the MVP items, generic additions other designs wanted, and the bugs and issues hit while writing it; read before designing host-started contexts, the program interface, function keys or the forms library's next version
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [proposal, host, runtime, toolchain, contexts, forms, bpms]
---

# Proposal: hosted apps — requirements

Requirements and problems only; the solutions are the implementer's. Every item comes from
`examples/bpms-app` (a leave-request app over a stub host library `bpms`) or from three other designs of the same
host, all type-checked at `84d88d2c4`. The example's
[WALKTHROUGH](../../examples/bpms-app/WALKTHROUGH.md) shows what the host does at each step. In this example a
**case** is a context (§17.1), and the host's **wiring** is one typed compile-time value, `const app = App: …`, in
`leave/app.ista`.

## A. MVP: what bpms-app needs

**M1 · The host calls an `ista` function in a context by key.**
- *Requirement:* the host starts an `ista` function in a context named by a key, with JSON arguments, and gets its
  result, the way live code does with `rt.call(key) f(args)` (§17.1). It must not need live code or an open
  `Runtime`.
- *Idempotency:* a call that would make a context already in the store starts nothing new.
- *Build:* `ista build` must accept these functions as starts. Today it answers "has no function a host may start".
- *Why:* every durable entry needs it. It starts a case (a service's `start`), delivers an answer
  (`inbox.deliver`), delivers a message (`cancel`), and runs an action or a schedule occurrence. Without it the
  only route is a resident live `main` holding a `Runtime` for the life of the version.
- *Shown in:* `leave/app.ista` (`start`, `messages`, `actions`, `schedules`), `bpms/inbox.ista` (`deliver`),
  `leave/process.ista` (`cancel`).

**M2 · A build for a host's starts needs no `main`.**
- *Repro:* `ista build <entry> --start <fn>` on a module without `live async fn main()` gives "declares no 'live
  async fn main()'". §17.1 ("every program has exactly one main") and §14 ("its host starts its main") assume one.
- *Why:* the host never runs a version as a whole. Each entry is started on its own.
- *Shown in:* `leave/dev-main.ista`, the stand-in.

**M3 · A program interface the host's build reads as data.**
- *Requirement:* one export, per program:
  - the compile-time value of a named constant (`/pkg/app.app`) as JSON, read as `/pkg/package` is read (§13.2);
  - every start's key, mark and parameter and result JSON Schemas;
  - every extern's key, kind and type, with the JSON Schema of an extern constant's type;
  - the externs each start or wired function can reach;
  - a diagnostic at a span for a host-level check, such as a `who` role name with no `Role` extern.
- *Why:* the host derives its manifest, install form (from the settings type), table schemas (from `Table<R>`),
  and the reach an admin approves, without a second ista front end. The bundle shows keys only.
- *Shown in:* `leave/app.ista`, `leave/settings.ista`, `leave/balances.ista`, `leave/roles.ista`.

**M4 · A function value computed at compile time has a stable key.**
- *Requirement:* a lambda in a top-level constant, keyed by its constant and field path
  (`/pkg/app.app.forms.approve.run`), and a top-level function named as a value, keyed by its start key (§17.3).
  - The key is what M3 exports for it.
  - The key is what `json` and extern arguments encode it as (§17.4).
  - The host can start or call it by that key.
  - Decoding a key gives the function back only in the same program, at its type.
- *Repro:* `extern fn _file(f: live async fn(Unit, Viewer) -> Int)` gives error 5101: "doesn't satisfy Encodable:
  it needs a JSON form, which no function has".
- *Why:* the wiring's functions are found by key. `inbox.ask(to, app.forms.approve, params)` must tell the host
  which form to draw for the item, and the host must later run that form for the approver.
- *Shown in:* `leave/app.ista`, and `bpms/inbox.ista` (`_startKey`, the stand-in returning `""`).

**M5 · Extern types checked per program, not per store.**
- *Requirement:* §17.2 "The runtime refuses a program whose extern declaration has a different type from the one it
  already holds under that name" must hold per program definition, not per store.
- *Why:* two releases of one app run side by side in one store. A changed `Balance` changes
  `extern balances: Table<Balance>`, and a new library major keeps its keys (see C4).
- *Shown in:* `leave/balances.ista`.

**M6 · A runtime API that activates a context without a resident runtime.**
- *Requirement:* the runtime host API must, given a context, run its ready executions and jobs until all wait. It
  returns:
  - the commits and the outcome;
  - the timers;
  - the jobs it queued, each with a stable key;
  - the extern effects of committed segments, which a discarded segment never yields;
  - the waypoints;
  - the logs.

  The host stores these as it likes and lets the context go idle.
- *Today:* `Runtime.open` resumes and serves a whole store from resident live code, and `/std/runtime`'s job loop is
  live code. The ista code doesn't change.
- *Why:* a case waits for days and must cost only storage. Runners are stateless and scaled out.
- *Shown in:* `leave/process.ista` (`_decided` waits; effects `cases.stage`, `notify.send`, `inbox._file`).

## B. Plus: generic additions other designs wanted

**X1 · A top-level function named as a value is a compile-time value.**
- *Repro:* `const app = App: … run: approve.approve` gives error 5026, "A top-level const needs a value compile time
  computes". A forwarding lambda, `fn(params, viewer, input): approve.approve(params, viewer, input)`, passes.
- *Why:* the wiring reads `run: approve.approve`, which is readability only, given M4.
- *Shown in:* `leave/app.ista`.

**X2 · Function values in annotation fields.**
- *Repro:* `@Service{form: request}` gives error 5909, "An annotation field needs a value a top-level const can
  compute".
- *Why:* one of the designs declared entries by annotation (`@Service`, `@Form`, …), with a field naming the
  function it pairs with. The example chose one `App` value instead.

**X3 · Annotations on extern constants and top-level constants.**
- *Repro:* `@Service{title: "y"}` on `extern other: Role` gives error 5903, "'@Service' has no meaning on an
  extern constant". The same happens on a `const`.
- *Why:* slots are extern constants. A role's title, or a table's indexes, would sit on the declaration itself.
- *Shown in:* `leave/roles.ista`, `leave/balances.ista`.

**X4 · Codecs for an associated type in generic code.**
- *Repro:* in a generic function over `M`, `Group<M>.Seen` isn't `Decodable` (error 5101). Decoding a submitted
  value had to be written once per form.
- *Why:* the host library decodes and checks any form's value generically.
- *Shown in:* a design that validated inside the library. The example avoids it, since the host decodes at the
  start boundary.

**X5 · Ista code calls into another context by key.**
- *Requirement:* `runtime.call(key) f(args)` from ista code (proposal 9).
- *Why:* a case messages another case, or an app hands work to a case of another app, without a host round trip.
  Today only the host can deliver (M1).

**X6 · Execution-time and memory budgets per run.**
- *Requirement:* a budget the host sets for a run or an activation, enforced by the runtime on the server and in the
  browser. Exceeding it ends the run with a deterministic panic, and nothing is committed.
- *Why:* app code is written by the people who use the host, and one loop must not stall the others.

**X7 · Split bundles.**
- *Requirement:* the runtime and shared libraries in one chunk, each release's code in another.
- *Today:* two forms and one page build to 722 KB with `dev-main.ista`. Each release repeats the runtime and the
  forms library.

## C. Bugs and issues found

**C1 · Narrowing lost after a `select` with a `return` case.** Checker.

```ista
ista const a = Inbox.create<Int>()
ista const b = Inbox.create<Int>()
ista async fn f() -> Int:
  let got: Int? = none
  while got == none:
    await select:
      case a.receive() as x:
        got = x
      case b.receive() as y:
        return y
  got
```

Warning 5421 ("always true") on `got == none`, then error 5001 ("Expected Int, found None") on the final `got`.
Replacing `return y` with `got = y` checks clean. *Shown in:* `leave/process.ista` (`_decided` returns an
`Outcome` to avoid it).

**C2 · `Json` is not `Decodable`.**
- *Repro:* `await runtime.delegate fetch()`, with `extern live async fn fetch() -> Json`, gives error 5101: "Bool |
  Int | … doesn't satisfy Decodable: it needs a JSON form, which a union has only as an optional or as literals".
- §17.4 gives `json.Json` identity codecs, and an extern may return it.
- *Why:* the host's data and ask jobs return raw JSON. One design returned JSON text and parsed it again.

**C3 · Key-typed parameter mismatches give an opaque message.** Diagnostic.
- *Repro:* with `fn eq<R: { [_]: Encodable }, K in keyof(R)>(self: Table<R>, field: K, value: R[K])`, a misspelled
  field (`balances.eq("persn", "u1")`) gives "Expected K, found String".
- *Repro:* the same call with `R` not yet known (`data.eq("person", p)` inside an array) gives the same message.
- It should name the field and the keys of `R`.
- *Why:* app code is often written by an assistant, and diagnostics are its only teacher.
- *Shown in:* `bpms/data.ista`, `leave/balances.ista`.

**C4 · Extern keys hold the mount path.**
- Keys are `/lib/bpms/_store.findRows(/lib/bpms/data.Query<R>, Int)`, so a host binding a library's externs depends
  on where each app mounts it.
- A dependency's deeper copy has other keys unless the root symlinks it (§13.2).
- Two majors of one library at one mount have the same keys.
- *Why:* the host binds its library's externs once, for every app and release. Today it can only require one fixed
  mount and pick the binding by the release's lock.
- *Shown in:* `leave/package.ista`.

**C5 · Variant name clashing with a prelude type.** Diagnostic.
- *Repro:* `enum Outcome { Decided(decision: Decision), Cancelled(cancel: Cancel) }`, then `case Cancelled(cancel)`,
  gives error 5426, "'Cancelled' isn't a variant". The constructor call gives error 5104, "Cancelled has no static
  function 'from'".
- The messages should say the name resolves to the prelude's `Cancelled` (§12).
- *Shown in:* `leave/process.ista` (renamed `Withdrawn`).

**C6 · Ownership diagnostics are hard to act on in generic library code.**
- In `bpms/forms.ista` (`run`), two callbacks given together (`open`, `check`) gave error 5725 (a possible cycle
  through a disposable). Only typing both `sendable` cleared it.
- Matching on `open(none).validate(value)` across an `await` gave error 5230 until it was wrapped in `clone(…)`.
- Neither message says which value is shared with what.

**C7 · FormBuilder: no optional field.** `Field<String?>` doesn't meet `FormNode`, so every field is required or
hidden. *Why:* a comment, a note or an optional date are ordinary.

**C8 · FormBuilder: a refusal with nothing to fix.** An empty field without `checks.answered()` fails `read()` and
gives no node error, so `validate` refuses the submission with `{}`. *Why:* the submitter sees a refusal and no field
to correct.

**C9 · FormBuilder's generator: `required` on an `integer` field emits `Check<String>`** (error 5001 in the
generated module).

**C10 · FormBuilder: sources are synchronous.**
- Sources are `extern fn`s, so a server check can't await a lookup, and the browser can't show `Loading` while one
  is out.
- *Why:* every lookup the host serves is awaited (a job on the server, a request from the browser).
- *Shown in:* `leave/request.ista`, whose days-left check runs after the form's own, in `forms.run`'s `check`.

**C11 · FormBuilder: `serve` reports nothing until a valid submit.**
- *Why:* the host keeps drafts, so it needs the current value with each `show`.
- Drafts load already, through `Group.make(graph, draft)`.

**Worked around, no change needed:**
- A job's identity is invisible to the externs it calls. Writes carry a `random.uuid()` op key drawn in their
  segment instead (§19.2): `bpms/data.ista`.
- Durable signals for answers: an `Inbox` in an `ista const`, filled by a call into the context, as `/std/runtime`
  does for job results (`bpms/inbox.ista`, with M1).
- A mount is two segments (§13.1): `/chysta` was refused with error 6008, and the library mounts at `/lib/bpms`.
