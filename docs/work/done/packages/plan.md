---
description: P18 packages — process, phases, waves and gates; read before forking or examining a packages phase
owner: tech-lead
status: done               # approved 2026-11-28, merged 2026-11-28
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, planning]
---

# Packages plan

Contract: [proposal 18](../../../proposals/done/18-packages.md), audited in [audit.md](audit.md). Design and
ownership: [design.md](design.md). Scope and acceptance: [phases.md](phases.md). The plan review is
in [plan-review.md](plan-review.md).

**Process.** Six phases plus integration. Each phase runs in its own worktree on the `packages`
integration branch.
- **Examiners:** every phase gets a cold reviewer and QA, except K1. K1 changes only spellings, and its
  falsifier is every golden matching the old one under the spelling map. K6 adds a security review, since it runs `git`
  on URLs from manifests and writes fetched trees.
- **Order is cut by dependency:**
  - Identity goes first, because everything prints and keys by it.
  - Manifests are Istalang, so K4 needs K2's paths.
  - The pure graph (K3) needs nothing and runs beside K1 and K2.
  - K5 and K6 split at C3 and C4, with e2e at integration.
- **A merge review** of the whole branch closes the work.

| Phase | After | Deliverable |
| --- | --- | --- |
| K1 | — | One module identity, spelled as the canonical path; import syntax unchanged. |
| K3 | — | The pure package graph: resolution, staleness, hash, vendor folder, sharing. |
| K2 | K1 | New import paths, the formatter's simplification, migration, spec §13.1. |
| K4 | K2, K3 | `/std/package`, the codec and seam, validation, root finding, the importable manifest, programs, `ista init`. |
| K5 | K4 | The loader over mounts from the lock and `vendor/`, internal modules and test privacy, the two-copies diagnostic. |
| K6 | K4 | Fetch, vendor, lock, verify; `add`/`remove`/`update` with sharing and rename warnings. |

Waves: K1 ∥ K3 → K2 → K4 → K5 ∥ K6 → integration.

**Gates.** Each phase: its acceptance in phases.md, then `npm run verify`, run by the tech-lead.
At the end: e2e after K5 and K6 both merge, the merge review, and the docs in phases.md *End*.
