---
description: debts static-overloads made or found — read before merging static-overloads
owner: tech-lead
status: active
applies_to: istalang
last_updated: 2026-12-17
tags: [debt, static-overloads]
---

# static-overloads — debts

- [x] **→ human (left on main, lead on autopilot: decisions.md)** Found on main (10d0fb071, formatter): `src/formatter/layout/lists.ts` has 11
  exports, so `npm run cohesion` (and verify) fails on main with "1 wide file"; unrelated to this
  task.
- [x] **→ human as a todo proposal (decisions.md)** (p1 review) Three overload discriminators remain: entry keys by position in the
  overload set, caller keys and start keys by signature. Position keys re-key every later sibling
  when an overload is inserted (durability). Key every overload by its signature, one
  discriminator; its own plan (Definition keys, snapshots). Decided out of scope in decisions.md
  ("Overloads stay keyed by position") but not yet in `docs/work/tracker.md`.
- [x] **→ human as a todo proposal (decisions.md, "Declaration identity spelling")** Caller keys (`checker/rules/callers/caller-keys.ts`, call-site) spell a named
  caller by its qualified name, which a static `Approval.render` of `/pkg/main` shares with a
  function `render` of `/pkg/main.Approval`: the two callers read one `Caller`. Entry keys keep
  module and name apart since static-overloads; caller keys would need the same, a change to
  durable caller keys.
- [x] **→ human as a todo proposal (decisions.md, "Declaration identity spelling")** (p1 recheck review) Root of the caller-key debt above: `qualifiedName`
  (`checker/surface/qualified-names.ts`) joins module and name with `.`, which module ids hold
  too, so `/pkg/main` + `Approval.render` and `/pkg/main.Approval` + `render` spell one name.
  Entry keys now spell `[module, name]` instead: a second spelling of a declaration's identity
  (no double standards). Every other reader of `qualifiedNameOf` as an identity is still exposed:
  caller keys, host-extern keys (`synthesized/boundary/host-externs.ts`), program-interface keys
  (`program-interface/description.ts`), Definition function names (`instanceNameParts`,
  `Tables.declarationHeader`), and the CLI's `namesDeclaration` (`--start`, `--const`). Fix once at
  the spelling (an unambiguous separator between module and name, or a spec rule refusing the
  clash), then let entry keys go back to the one spelling. Ends the interim: entry keys' JSON pair.
