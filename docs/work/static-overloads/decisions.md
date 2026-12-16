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
