---
description: cold review of hosted-app P7 (contract, appkit by feature, leave, platform over the message host) — read before fixing P7's review findings
owner: hosted-app
status: active
applies_to: examples/hosted-app
last_verified: 2026-12-19
last_updated: 2026-12-19
tags: [hosted-app, review, p7]
---

REVIEW: phase 7 (f4e0c0ff..a47e87d1)
VERDICT: changes required

A second witness, not an instruction: validate each finding against the code and decide.

QUALITY — must fix
1. Single source of truth — "has this query been asked since the last reask" lives twice:
   `Scope.answered` (appkit/reactive/state.ista) and `asked` (appkit/views/view-instance.ista),
   reset together in `askAgain`. They also have different lifetimes, which is a live bug: a `Props`
   remount (`mount(draws, decoded, mounted.scope.values())`) builds a new `Scope` with no answers,
   while `asked` survives, so every query whose key was asked stays `Loading` until the next `Opened`
   or call. Today the ordering Opened→Props→Answered hides it; any `update(props)` to a view with a
   query (process-initiated) hits it. Fix: one map, in `Scope` (`unanswered()` marks what it returns
   as asked; `answer` records the answer), so it dies with the scope and a remount re-asks; drop
   view-instance's `asked`. Optionally carry the answers across a remount as states are, so it
   doesn't flash `Loading`.
   cost if unfixed: every future view with a query and changing props is silently stuck.

2. No double standards / Step back — sending a leave request has two shapes: the Leave page
   (`request/home.ista`: `button(call: sendRequest)`, `serve(sendRequest)`, spawned `run`) and the
   Request leave service (`request/form.ista`: `button(respond:)`, `FormProps.sent` branch, `run`
   awaited in the service's context, `update`+`keep`). Same form fields, same act, two transports
   and two views. The service could be `show(…homeView-like…, serves: [serve(sendRequest)])` +
   `keep`, deleting `FormProps`, `requestForm`'s `sent` branch and the awaited `run`. If the "Sent"
   note is load-bearing, say why beside it.
   cost if unfixed: a request-flow change (validation, approvers) is made twice, and readers learn two
   ways to submit.

3. DRY — "does person hold role" has two homes: `platform/installation/installation.ts` `holding`
   (behind the `holds` extern) and `platform/slots/slots.ts` `admits`, which re-reads `members` and
   `roles.includes(role._type)` itself. Export one `holds(person, role)` from installation; slots
   calls it.

QUALITY — filed as debt (docs/work/hosted-app/debts.md, 8ecc85950)
1. `runtime.keyOf(f) ?? panic` ×3 (serve, query, button): the wire's function naming, three homes.
2. Listing/context-name knowledge spread over app.tsx, leave.test-kit.ts and slots.ts (`'service:'`).
3. `leave/settings.ista` defaults duplicated by the installation's binding.
4. Nits: stale file refs in state.ista/button.ista banners; nested fns redefined per loop iteration in
   view-instance.ista.

CORRECTNESS
1. Acceptance miss: the contract package is 166 code lines (app 27, mailbox 23, people 8, schedules
   70, screen 23, tables 15), against "under 150". Trim (e.g. `_atTime`/`_dayOf` folding, `Month`
   on one line) or take it to the human per the plan's size rule.
2. Test gap against messaging-design.md §10: no appkit `.test.ista` covers show.ista's protocol
   (unserved call/query answered `Err`, served fn runs as the viewer, call re-asks queries, `Started`
   after release retires, `Opened` answered with latest props). The scenario covers an unserved
   `Call` only; an unserved `Ask` is untested. Finding 1 above would have been caught by "a call's
   answer asks the queries again" plus a props update.
3. No `reports/p7.md` phase report.

ARCHITECTURE DOC
`docs/arch/architecture.md` is untouched and needs nothing for an example. The spec change (§17.3
`--const` keeps every start) is documented in spec, build.ts and tests consistently.

ROOT CAUSES
- State owned by the wrong unit: view-instance.ista keeps bookkeeping about the scope's queries
  outside the scope, so the scope's lifecycle (remount) and the bookkeeping drift. The rule "derive
  from, or live inside, the owner" was applied to states (`values()` carried across) but not to
  queries.
- The leave app was ported feature-for-feature from the old shape (a Request leave service beside
  the Leave page) instead of being re-asked under the new model, where `serves` makes the service a
  thin `show`; the old split survived as two transports.

## Re-review 3 (after 9375beaa9, apps register through init)

VERDICT: changes required

Paid: the contract is 81 code lines; schedules moved to appkit; several apps installed at once; the
`places.ts` and `holds` findings carried over.

QUALITY — must fix
1. Local reasoning / one representation per meaning — `show.ista`'s `_showing` is an `ista const`,
   one per **context** (§7.1), but since the redesign every page and service process is a spawned
   instance in one app context (`leave/N`). So per-process facts live in context-wide state:
   - `_showing->here` is set by `process()` and read by a later `show` in the same process, across
     `page()`'s `await load()`. Any other `Open`/`Start` handled before that load resolves overwrites
     it, and the page's view is listed in the wrong place. A probe with four concurrent opens/starts
     placed everything correctly only because the mock table store's jobs settle inside the same
     activation. A real async store (network) ends the activation at that await.
   - `process()` waits while `_showing->views.size() > 0`: that counts every person's views in the
     app, kept pages included, so no process ends while any page is open anywhere. One `emptied`
     inbox has several waiters, so one retire wakes one arbitrary waiter.
   Fix direction: pass `here` explicitly (e.g. the run gets it, or `page()`/the service default takes
   it from a value the process holds), and count a process's own views (keyed by the showing
   instance), not the context's. The P6/P7 assumption "one context = one process" no longer holds.
   Re-check `mailbox.ista`'s `_box` (one queue and one interceptor per context) under that light.

CORRECTNESS
1. Still no `reports/p7.md`.
2. Minor: `installApps` sends `Boot` without awaiting registration, so a `/me` right after a restart
   can list nothing until the app's activation runs.

ROOT CAUSE
The context, the unit `ista const` is scoped to, changed from "one process" (`page:leave:sara`) to
"one app", and the code that stored per-process state in context constants was not re-audited.

## Re-review 4 (after 543924222)

VERDICT: approve

Must-fix 1 of re-review 3 is withdrawn: an `ista const` is one per instance in the runtime
(context-constants.ts, kept per snapshot), so each page or service process has its own `_showing`
and `_box`. The spec's "one per context" wording misled the review (filed as debt). Registration
is now awaited after `Boot`. The struct-over-fields refactor reads fine; one nit filed.

## Re-review 5 (merge-review reopen 2: 11372af4d, dbc84e8a4, ec4a0eac5)

VERDICT: approve with debt

adopt/forget on the executor (one place where the store and wakeups change together), `RemovableStore`
as a narrow extension, `hasMain` replacing the `hosted` flag, and dropping the persistence nobody
needs are simplifications. One debt filed: the observable idle across the wire is test-only
bookkeeping that lives in the host; the test kit's injected `fetch` is the cheaper home for it.
