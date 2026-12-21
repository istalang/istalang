---
description: plan for stable persistence — process and four serial phases (durable keys, keyed parks, fingerprints, legend and translation) with acceptance criteria; read before forking or examining a stable-persistence phase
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

**Four phases in series, all in the task's worktree. Reviewer and QA on each; a merge review.**
*Why:* the phases share data contracts, not just files: P3's fingerprints spell identity with
P1's key module, P2 and P3 both spell positions from normalized code and both extend function
entries, and P4 reads all three. Running them in parallel would mean two spellings or a stub
of one; in series each phase builds on the last one's merged shape. Keyed parks come before
fingerprints because "the keeps cover every live register on every corpus entry" is the claim
most likely to overturn the design. Persistence is sensitive, so every phase is examined.

- Shared decisions for `docs/arch/architecture.md` before P1:
  - persisted indexes have keys, and a program's legend gives them meaning; snapshots stay positional;
  - one checker-owned module spells durable keys for functions and types (entry, caller and table
    keys), ties a parameter; lowering reads it through the checker's surface;
  - source identity (fingerprints, positions) is spelled from normalized code and durable keys,
    never the compiler's tree;
  - every restore goes through translation; the same program is the identity plan.
- Verify per phase: what its diff can affect, plus the snapshot and restore suites.

## P1 · Durable keys

Scope: design §1. Lift `#codeOf` into `normalizedCode(tree, node): NormalizedCode` (`text`,
`spanOf(inner)`), unchanged in behaviour: keys tolerate its flat text, since a tie falls to the
ordinal (P2 replaces its body). The one checker-owned
key-spelling module (§6.1's rule, ties a parameter: callers none, entries ordinal), merging
`CallerKeys.#typeKey` and `tableKey` into one type walk; lowering reads it through a widened
`CallerKeyQueries`. Types and dictionaries numbered by key (by its spelling since P4); `typeKeys` and
`dictionaryKeys` beside `functionKeys` in the Definition and run tables; variant fields in name
order.

Acceptance:
- Inserting code (a function, a comment, an overload, a lambda of another type) above a function,
  overload or lambda leaves its entry key unchanged (property test over generated edits).
- `test/golden/caller-keys.test.ts` is regenerated, and its only changes are module and name kept
  apart.
- Every persisted function, type and dictionary index equals the rank of its key (of its digest in
  P1; of its spelling since P4, which a validator can't see: it refuses two keys alike).
- No offset (`EntryKeys.node`) and no overload position spelled anywhere; one type walk serves
  caller and table keys. Top-level overloads tied on declared parameter types take the tie
  ordinal, and the report names each such case found.

## P2 · Keyed parks

Scope: design §3 and §2's normalized code and positions. `normalizedCode` becomes the
formatter's canonical output at unbounded width, comments dropped, the printer mapping `spanOf`;
it moves beside the formatter, and the checker → formatter edge is allowed;
QA's formatter property test (P1 commit 97432e3c2, `src/formatter/normalized-code.test.ts`) moves
here. Positions as spans in normalized code; `park` `site` and
`keeps`, the keeps being reads of the park; roles on the flow IR's shared-site temporaries; the
validator; snapshot format 12 writes kept registers only, transients by keep.

Acceptance:
- Reformatting at any width (the formatter property test) leaves normalized code unchanged;
  moving a statement out of a block, or any token change, changes it.
- Per park, live-after minus `dst` equals `keeps` exactly; the validator passes on every
  optimized corpus, std and example entry.
- Reformatting a module, adding comments, or building it with optimization on and off leaves
  every site and keep key unchanged, and every park keeps the same keys.
- Snapshots carry no dead register; every existing snapshot and restore test passes.

## P3 · Fingerprints

Scope: design §2's fingerprints: a `fingerprint` on each ista instance (its entry, or its
dictionary where instances share the entry), spelled from normalized code and P1's keys only, or, for
code lowering built with no body, from its lowered code.

Acceptance:
- Reformatting, comments, and optimization on and off leave every fingerprint unchanged.
- Editing a body, a type it reaches (through fields and variants too), or a static callee's
  signature changes the fingerprint; editing a callee's body does not,
  unless it changes the context the callee needs.
- While a key and its fingerprint hold across an edit, every park keeps the same keys, of the same
  types.

## P4 · Legend and translation

Scope: design §4 and §5. Capture names in function entries; the `istalang-legend` format; the
store keeps a legend per program hash at every deploy, both kinds; every restore through
`translated`, with refusals (the key-rewrite seam dropped: design §5); a built (browser) module's size: P1's keys grew it 62% (release-size budget
raised to 578,000 raw / 87,000 brotli); P4 carries only what a built module's deploy needs (its
legend, or keys a deploy derives it from) and brings the budget back down, the program hash still
covering what was left out; keep types by key in the fingerprint; P3's leftover banner comments in `fingerprinted-code.ts` (over-long lines, the requirement-caller clause); `docs/arch/runtime.md` and `definition.md`
updated.

Acceptance:
- Every existing restore test passes through `translated` (the identity plan).
- A snapshot written by a debug build restores in the release build of the same source and ends
  as an uninterrupted run does (property test over the conformance corpus's persistent programs).
- A snapshot restores across an unrelated edit (an added function, type, or field with a
  default) and ends as an uninterrupted run does; identity of shared objects is kept; an added
  field's default runs its declared expression.
- Each refusal (changed fingerprint, missing site or keep, field without a default, a failing
  default, removed variant) refuses the load whole, naming the item.
- A built module's redeploy reads its predecessor's snapshots.
