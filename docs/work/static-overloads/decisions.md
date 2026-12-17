---
description: decisions the lead made on the human's behalf for static-overloads (autopilot) — read to review them
status: active
applies_to: static-overloads
last_updated: 2026-12-17
tags: [static-overloads, decisions]
---
# static-overloads — decisions

## Plan approved by the lead

- Question: approve the plan (autopilot came before planning).
- Decided: approved as written in plan.md.
- Why: one root cause, a small fix with a shared query; the human asked for the fix after call-site.
- Alternatives: none weighed beyond the scope below.

## Overloads stay keyed by position, not signature

- Question: function keys tell overloads apart by position among their name's declarations, while
  caller keys (call-site) and start keys use the signature: three discriminators. Unify now?
- Decided: no; the fix keeps position keys and only makes statics use them. Proposed to the human
  as a todo: key every overload by its signature, so inserting an overload re-keys none of its
  siblings (durability, one discriminator).
- Why: the task is a bug fix; changing every function key is a format and durability change of
  its own, worth its own plan.
- Alternatives: signature keys now (larger blast radius: every overloaded function's key, persisted
  Definitions and snapshots).
- Shows in: plan.md final state.

## Module keys independent of the prelude

- Question: `topLevelFunctions` joins the prelude's overloads, so a module function sharing a
  prelude name gets a `/0` key that depends on the prelude. Fix here?
- Decided: yes, as part of the shared overload-set query.
- Why: same root (no one query for "the overloads a declaration is among"); fixing the query once
  covers both.
- Shows in: plan.md AC4.

## Main's cohesion failure left to its owner

- Question: `src/formatter/layout/lists.ts` has 11 exports on main (10d0fb071, formatter work
  committed straight to main), so `npm run cohesion` and verify fail on main. Fix it here?
- Decided: no. The phase was verified with every verify step but cohesion; the failure is
  reported to the human.
- Why: unrelated to this task, from formatter work done outside any task, possibly still in
  progress in another session; touching it risks conflicting with that work.
- Alternatives: split `lists.ts` here, or encode it in `tsm.json`.

## Discriminator debt routed to the human

- Question: the reviewer filed "three overload discriminators" as debt for the tracker.
- Decided: settled as the todo proposal recorded above ("Overloads stay keyed by position"); the
  lead does not edit `docs/work/tracker.md` or `todo.md` on the human's behalf.

## Declaration identity spelling

- Question: `qualifiedName` joins module and name with `.`, which module ids hold too
  (`/pkg/main` + `Approval.render` = `/pkg/main.Approval` + `render`). The phase's duplicate-key
  guard turned that clash into a crash; the fix keyed entries by the `[module, name]` pair, a
  second spelling beside `qualifiedName`, still used as identity by caller keys, host-extern keys,
  program-interface keys, Definition function names and the CLI's `--start`/`--const` names.
  Fix it here?
- Decided: no; proposed to the human as its own task: one identity spelling (the pair) for every
  reader that means identity, `qualifiedName` kept for host-facing text with its clashes
  diagnosed, or an unambiguous separator in every key.
- Why: pre-existing; the remedy changes host-visible key text (spec §17.3) and durable keys
  (call-site's caller keys), the kind of key-format decision the human has made himself in
  call-site. Module ids legitimately hold dots (`x.gen`, `x.test`), so forbidding dots is no
  option.
- Alternatives: change the separator here; keep `qualifiedName` in entry keys and let the guard
  defer to the existing start-clash diagnostic.
- Shows in: `entry-keys.ts` (the pair), debts.md.
