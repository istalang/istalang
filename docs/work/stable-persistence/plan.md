---
description: plan for stable persistence — process and three phases (durable keys, keyed parks, legend and translation) with acceptance criteria; read before forking or examining a stable-persistence phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-21
last_updated: 2026-12-21
tags: [plan, runtime, persistence, snapshot]
---

# Stable persistence: plan

Final state: `design.md`. Raw research: `research/`. Internal only: no spec change.

## Process

**Three phases: P1 and P2 in parallel, then P3. Reviewer and QA on each; a merge review.**
*Why:* keys and parks touch disjoint code (key spelling and table order vs. waits, `park` and the
snapshot frame), and translation needs both; persistence is sensitive, so every phase is examined.

- P1 works in the task's worktree, P2 in its own. Each bumps the Definition or IR version it
  changes; the second to merge rebases its bump.
- Shared decision for `docs/arch/architecture.md` before any phase: "persisted indexes have keys,
  and a program's legend gives them meaning; snapshots stay positional".
- Verify per phase: what its diff can affect, plus the snapshot and restore suites.

## P1 · Durable keys

Scope: design §1 and §2. One entry-key spelling shared with caller keys; types and dictionaries
numbered by key digest; `typeKeys` and `dictionaryKeys` beside `functionKeys` in the Definition and
run tables; variant fields in name order; capture names in function entries; function fingerprints.

Acceptance:
- Inserting code (a function, a comment, an overload, a lambda of another type) above a function,
  overload or lambda leaves its key unchanged (property test over generated edits).
- Every persisted function, type and dictionary index equals the rank of its key's digest; the
  validator refuses otherwise.
- Reformatting a module, or building it with optimization on and off, leaves every fingerprint
  unchanged; editing a body, a mentioned type or a callee's signature changes it.
- `entry-keys.ts` spells no offset and no overload position; one module spells durable keys for
  both entries and callers.

## P2 · Keyed parks

Scope: design §3. `park` `site` and `keeps`; roles on the flow IR's shared-site temporaries; the
validator; snapshot format 12 writes kept registers only, transients by keep.

Acceptance:
- The validator passes on every optimized corpus, std and example entry.
- Every `park` in a debug build and its release build of the same source has the same site and
  keep keys.
- Snapshots carry no dead register; every existing snapshot and restore test passes.

## P3 · Legend and translation

Needs P1 and P2. Scope: design §4 and §5. The `istalang-legend` format; the store keeps a legend
per program hash at every deploy, both kinds; `translated` at restore with refusals and the
key-rewrite seam; `docs/arch/runtime.md` and `definition.md` updated.

Acceptance:
- A snapshot written by a debug build restores in the release build of the same source and ends
  as an uninterrupted run does (property test over the conformance corpus's persistent programs).
- A snapshot restores across an unrelated edit (an added function, type or field with a default)
  and ends as an uninterrupted run does; identity of shared objects is kept.
- Each refusal (changed fingerprint, missing site or keep, field without default, removed variant)
  refuses the load whole, naming the item.
- A built module's redeploy reads its predecessor's snapshots.
