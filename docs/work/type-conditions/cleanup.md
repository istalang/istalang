---
description: type-conditions cleanup pass — partition of audits A–D into forks c1–c3, file ownership, rules and examiners; read before working on or reviewing a cleanup fork
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-05
last_updated: 2026-12-05
tags: [type-conditions, cleanup, audit]
---

# Cleanup pass (after the merge review)

Input: `audit-{A,B,C,D}.md`. Each finding is a second opinion: verify it, then apply it, or skip it with a one-line reason in
the report. The goal is less code and one way per concern. Lines fall; behaviour stays, except for the bug noted under c2.

| Fork | Findings | Owns | Reviewer |
| --- | --- | --- | --- |
| c1 | A (all), B (all), incl. A's root cause 1 (`conditionOf` taking conjunction-shaped partials) where it nets fewer lines | `checker/types/`, `checker/constructs/` | melo (A), levi (B) |
| c2 | C (all), incl. its root causes where they net fewer lines | the rest of `checker/` | bono |
| c3 | D (all), plus C#8 (`fields-read-by-name.ts`, with D#9's `namesReadByName`) | `src` outside `checker/`, plus `checker/lookup/fields-read-by-name.ts` | vena |

- **Shared edges.** A finding's call sites outside its owner's folders are edited by that owner (e.g. c1 updates
  `program-checker.ts` for B#1; c2 updates `lowering/…/parts.ts` for C#11). The later fork resolves conflicts when it
  rebases.
- **Behaviour.** Questions in the audits stay behaviour-preserving: A#7's sorted spelled shape key and C's `admitting`
  question are kept unless the change is a proven bug. C's `candidateBoundGoals` loud `endless` site is a bug: c2 fixes it
  test-first, in a commit of its own.
- **Commits.** Refactors only, one or more `refactor(...)` commits; c2's bug fix is a separate `fix(...)`.
- **Examiners.** The reviewer(s) named above, who wrote the audit; no qa, because the full suite is the check for a
  behaviour-preserving change. The lead runs `npm run verify` after each fork lands.
