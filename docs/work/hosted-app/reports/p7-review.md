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
