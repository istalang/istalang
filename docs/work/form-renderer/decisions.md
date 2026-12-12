---
description: decisions the lead made on the human's behalf on autopilot in form-renderer — review these after the task
owner: tech-lead
status: active
applies_to: examples/FormBuilder
last_verified: 2026-12-12
last_updated: 2026-12-12
tags: [decisions, form-renderer]
---

# Form renderer: decisions on autopilot

## Merge review triage: what gets fixed

**Question:** the merge review (lazu) asked for three must-fixes: the renderer's tests live in the root
`test/`; two calling conventions for host externs; the bench kit copies the supplier mocks. It also
raised two nits and a docs update.

**Decided:** fix all three must-fixes, both nits and the docs, before `task done`. The extern
convention is unified on the spread shape that spec §17.3 already specifies. That changes
`HostExterns` in `istalang/live`, and the `externsOf`/`spreading` adapters go.

**Why:** these are the user's top priorities (DRY, no double standards, cohesion). The spread shape is
already the spec's.

**Alternatives:** leave #2 as a tracker item. This was rejected because AGENTS.md forbids wrapping an
API mismatch instead of unifying it.

**Shows in:** P2's follow-up commits.

## P2's dev fixes everything, not a new phase for the toolchain change

**Question:** should the extern-convention change go to a separate fork or phase?

**Decided:** buni (P2's dev) fixes every finding in the task worktree. Herd shows p2 as reviewing again, because the merge reviewer's tracker commit reopened it, so `phase reopen` refused.

**Why:**
- The test move (#1), the extern change (#2) and the mocks (#3) touch the same files:
  `form-session.ts`, the renderer tests and the bench kit.
- Herd refuses to add a phase to an approved plan once a phase has started.
- niva and zere re-examine p2, and lazu re-examines the merge, so the toolchain change is still examined.

## The npm workspace stays

**Question:** once the tests sit inside FormBuilder, is the root npm workspace still needed?

**Decided:** keep it. Update `docs/arch/architecture.md` and AGENTS.md to say the root is a workspace
root holding `examples/FormBuilder`, and why.

**Why:** the root `npm run verify` runs FormBuilder's tests and the generator. Without the workspace,
every checkout needs a second `npm install` inside FormBuilder before verify passes.

**Alternatives:** a standalone FormBuilder with its own lockfile. This was rejected when the human
picked the workspace default at planning.
