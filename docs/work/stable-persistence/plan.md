---
description: plan for stable persistence — process and three phases (durable keys, source identity and keyed parks, legend and translation) with acceptance criteria; read before forking or examining a stable-persistence phase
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
*Why:* keys and source identity touch disjoint code (key spelling and table order vs. normalized
code, waits, `park` and the snapshot frame; the normalized-code module they share lands before
the split), and
translation needs both; persistence is sensitive, so every phase is examined.

- **Before the split,** the lead commits the lift of `#codeOf` into
  `src/compiler/syntax/tree/normalized-code.ts`: `normalizedCode(tree, node): NormalizedCode`
  (`text`, and `spanOf(inner)`, an inner node's span in that text), a move plus `spanOf`, no change
  in behaviour. Both phases import it; neither edits it.
- P1 works in the task's worktree, P2 in its own. Each bumps the Definition or IR version it
  changes; the second to merge rebases its bump.
- Shared decisions for `docs/arch/architecture.md` before any phase: "persisted indexes have keys,
  and a program's legend gives them meaning; snapshots stay positional"; "one module spells durable
  function keys, for entries and callers, with ties a parameter"; "source identity (fingerprints,
  positions) is spelled from normalized code, never the compiler's tree".
- Verify per phase: what its diff can affect, plus the snapshot and restore suites.

## P1 · Durable keys

Scope: design §1. One key-spelling module for entries and callers (§6.1's rule; ties a parameter:
callers none, entries ordinal); types and dictionaries numbered by key digest; `typeKeys` and
`dictionaryKeys` beside `functionKeys` in the Definition and run tables; variant fields in name
order.

Acceptance:
- Inserting code (a function, a comment, an overload, a lambda of another type) above a function,
  overload or lambda leaves its entry key unchanged (property test over generated edits).
- `test/golden/caller-keys.test.ts` is regenerated, and its only changes are module and name kept
  apart (no old key is kept for compatibility: nothing relies on them).
- Every persisted function, type and dictionary index equals the rank of its key's digest; the
  validator refuses otherwise.
- `entry-keys.ts` spells no offset and no overload position; one module spells durable keys for
  both entries and callers.

## P2 · Source identity and keyed parks

Scope: design §2 and §3. Function fingerprints; positions; `park` `site` and `keeps`; roles on the flow IR's shared-site
temporaries; the validator; snapshot format 12 writes kept registers only, transients by keep.

Acceptance:
- Reformatting a module, adding comments, or building it with optimization on and off, leaves
  every fingerprint, site and keep key unchanged; editing a body, a type it reaches (through
  fields too) or a callee's signature changes the fingerprint.
- The validator passes on every optimized corpus, std and example entry.
- Snapshots carry no dead register; every existing snapshot and restore test passes.

## P3 · Legend and translation

Needs P1 and P2. Scope: design §4 and §5. Capture names in function entries; the
`istalang-legend` format; the store keeps a legend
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
