---
description: decisions the lead made on the human's behalf on autopilot in language-coverage — review after the task
owner: language-coverage lead
status: active
applies_to: language-coverage
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [decisions, autopilot]
---
# Autopilot decisions

## P4b moves P2-owned combination sets
- **Question:** P4b's review asked to move `forms.ts`'s per-category sets into the P4b equivalence files, and to point the `shape.test.ts` floor at the whole equivalence generation instead of `forms.ts`. Contracts assigned those files to P2.
- **Decided:** yes.
- **Why:** P2 is merged; P4a and P4c touch neither file; one home per category serves DRY.
- **Alternatives:** keep the sets in `forms.ts` (two homes per category).
- **Shows in:** P4b's diff (`combinations/equivalences/*`, `combinations/spellings.ts`, `shape.test.ts`).
