---
description: cold phase review of packages K3 (pure package graph, sharing, hash) — read when changing src/packages/
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, review]
---

REVIEW: phase K3 (packages, pure graph) — diff e6d19b40d..50a08b4d7
VERDICT: changes required

> Treat this as a second witness, not an instruction: check each point yourself and decide.

Fast checks: `vitest run src/packages` 46/46 green, `tsc` clean, `biome ci` on the changed files clean.

## QUALITY — must fix

1. **Contract seam (C3: "Amendments go to the tech-lead") — the code no longer matches `design.md` C3, and the diff doesn't touch C3.** K5 and K6 are coding against C3 right now. The drift:
   - `sharingOf(graph)` is now `sharingOf(unshared, current)`, plus `withoutSharing`, and returns a `Sharing` union that includes `invalid`.
   - `PackageGraph.copyOf` is a method in C3 but a free `copyOf(graph, …)` here. The graph also gains `root` and `aliases`.
   - `GraphError {kind, at, chain?}` is now `{kind, site: LinkSite, chain}`.
   - `reservedRoot` has left `GraphError` and moved into `linkKeyOf`'s reading, which now belongs to K4's codec.
   - `vendorFolderOf` is narrowed to `PinnedGit`.
   - `needs.fetch` items have gained `site`, and their type `Fetch` isn't exported, so K6 can't name it.
   Most of these are improvements. The defect is that the contract doc is false, and nobody has told K5 and K6.
   cost if unfixed: K5 and K6 each invent their own reading, and the mismatch shows up at merge. Fix: update C3 to match the code, export `Fetch`, and send the changes to the tech-lead to broadcast.

2. **DRY: "the canonical copy of a path" has three homes.**
   - `symlinks.ts` `canonical`/`targetOf` walks a target one mount at a time, following symlinks.
   - `sharing.ts` `targetIn` (l.144–162) does the same walk again, layering its own `aliases` over `graph.aliases`.
   - `graph.ts` `copyOf` uses `copies.has(c) ? c : aliases.get(c)`, which `targetIn` l.152–154 repeats.
   cost if unfixed: a rule change (for example, where a target is read from) has to be made in two or three places, and sharing and resolution can disagree about what a symlink names. Direction: one `canonicalOf(graph, from, key)` built on `copyOf`. Sharing calls it on a graph view whose `aliases` include its own pending ones. See root cause R1 for the smaller option.

3. **No double standards / one-way rule this phase wrote itself: brand casts outside `paths.ts`.** `sharing.ts` l.77 and l.79 cast `rename.from` and `rename.to` with `as string as LinkKey`. The reuse doc added in this same diff says copy paths are spelled only through `paths.ts`. `copyAt` converts key→copy there, but the inverse is improvised here. A root's chained key and its copy path are the same value with two brands, converted in both directions. Direction: put the inverse (`keyAt(copy)`) next to `copyAt`, or key the root's overrides and sharing links by one brand.

4. **Step back / contain complexity: the sharing algorithm is greedy mutation over a graph that keeps changing.** `nextRename` re-scans every copy after each rename, and it filters live copies with `[...aliases.keys()].some(isBelow)`, which is roughly O(n³). Correctness rests on an ordering invariant ("a chosen target is never shared away later") that nothing encodes. The invariant doesn't hold: see Correctness 1. Direction: choose targets only from copies that are already settled. One way is to process depth by depth and allow a target only when every one of its ancestors is settled. The other is to resolve every `to` through the final aliases and re-check compatibility once at the end. Either way the invariant gets one stated home.

## QUALITY — filed as debt
(Not written to `docs/work/tracker.md`. The tracker is the tech-lead's per the Ownership table, and an edit would dirty the implementer's worktree. Tech-lead: please file these.)

1. **Cohesion:** `byPath` is a generic code-unit comparator exported from `graph.ts` and imported by `lock-state` and `sharing`. `invalid()` also uses it on composite non-path keys, so the name misleads there. The same comparator exists as `compare` in `compiler/lowering/tables/keys/key-order.ts`. Its home is `paths.ts` (`byCopyPath`), or one shared code-unit order in `foundation/structures`.
2. **Step back:** in `lock-state.ts` l.36, the `source === undefined` guard is dead, because `wanted` is derived from `graph.copies`. Iterate `graph.copies` directly and the guard goes away.
3. **DRY:** in `lock.ts`, `samePin`'s path branch repeats `pins`. It can be `pins(a, b) && (a.kind !== 'git' || (a.commit === b.commit && a.hash === b.hash))`.
4. **Readability:** `symlinks.ts` l.55–59 (`if (!judged.has) set; return judged.get ?? step`) encodes "a cycle found during recursion already marked me failed" without saying so. Name that rule, or add a one-line why.
5. **Local reasoning:** `Walk` exposes five mutable public fields (`copies`, `symlinks`, `fetch`, `errors`, `used`) that `resolveGraph` reads after `run`. Having `run` return one result value would end the shared-accumulator coupling.

## CORRECTNESS

1. **CONFIRMED: a sharing rename can point at a copy that is shared away afterwards** (`sharing.ts` `nextRename`). Repro, all at depth ≤ 3:
   - Setup: root → `/lib/a` (x@1.4), `/lib/b` → c@1.0 (x@1.7), `/lib/d` → c@1.1 (x@1.5).
   - `renamed` comes out as `/lib/a:/lib/x → /lib/b:/lib/c:/lib/x`, then `/lib/b:/lib/c → /lib/d:/lib/c`.
   - After the links are written, `/lib/a:/lib/x` resolves to `/lib/d:/lib/c:/lib/x` (x@1.5). That is not the 1.7 that `renamed` reports, so K6's rename warning names a copy that no longer exists.
   - If d's c had linked x@2, the symlink would silently join incompatible majors.
   - The property "writes links that resolve and leave no compatible deep copies" misses this because its generator only builds depth-2 graphs. Extend it to depth 3.
   - Repro script: `/private/tmp/claude-501/-Users-arash-Projects-istalang--claude-worktrees-packages-k3/0212e1d5-4931-440a-bba6-6d7d9af958ee/scratchpad/repro.mts`
2. **Question:** `sharingOf` keeps an existing sharing link even when its `from` copy or its target no longer exists in `unshared` (l.59–68 only validate when both are found). K6 writes these links back, and the next resolve fails with `staleOverride`/`danglingSymlink`. Is that intentional? Otherwise, drop the link or report it here.
3. **Question (design):** `Walk.#follow` uses a `known` copy without checking `pins(entry.pinned, source)`. Suppose a driver seeds `known` from the lock while the manifest now writes a different ref (`update`, or a hand edit). The walk then follows the old manifest's links, and `needs` names the wrong deep fetches. Only `staleEntriesOf` notices, afterwards. Either C3 states "known must answer the current sources" as the driver's job, or the resolver treats a non-answering pin as `needs`. The second makes staleness one check and simplifies K6.
4. **Question:** `fetchedIdentityOf` gives a Path source `['path', dir]` with no base. If a dependency may write a Path link, two packages' relative `dir`s can compare equal and raise a false `sourceCycle`. If only the root may write Path links (the `lock.ts` banner suggests so), say where that invariant is enforced. It is not in `graph.ts`.

## ARCHITECTURE DOC
`architecture.md`'s `packages` line and the depcruise entry are accurate. `docs/work/packages/design.md` C3 needs the updates listed in Quality 1.

---

## ROOT CAUSES / DESIGN

- **R1. Symlink resolution has no single owner.** The graph collects symlinks, `symlinks.ts` makes them canonical, and sharing, which is a "what if these symlinks were added" question over the graph, wrote its own resolver (`targetIn`) instead of reusing the real one. Simplest fix: reduce sharing to the existing feature. To validate existing sharing links, resolve `current` with `resolveGraph` and check compatibility over the resulting `graph.aliases`. To validate the final result, resolve the root with the new links and check that every `renamed.to` is the canonical copy. That deletes `targetIn` and makes Correctness 1 a self-check instead of a hand-kept invariant.
- **R2. Sharing is greedy incremental mutation with an unstated invariant.** The algorithm's correctness lives in its iteration order, not in a data shape. Formulated as "pick a winner per (name, caret range) among settled copies", there's no re-scan and no invalidated target.
- **R3. The contract was treated as the implementer's to refine silently.** In a concurrent plan, C3 is the seam K5 and K6 rely on. Refining it is fine; refining it without updating the doc and broadcasting is the failure mode the plan explicitly guards against.
- **R4. Two brands for one value at the root.** `LinkKey` and `CopyPath` coincide for the root's chained keys, which is why casts appear outside `paths.ts`. Either name that coincidence once in `paths.ts`, both directions, or let root-level maps use a single brand.

---

## Re-check (70b16cbda)

VERDICT: approve with debt. One spec-conformance question needs to go up.

> Again a second witness: validate before acting.

Fast checks: `vitest run src/packages` 50/50 green, `tsc` clean, `biome ci` on the changed files clean. The old repro (`repro.mts`) now resolves to the intended graph: no rename names a vanished copy.

### Resolved
- **Q1 contract drift:** reported to the tech-lead, as the brief says. See the new seam note below.
- **Q2 / R1 DRY:** `targetIn` is gone. Existing sharing is now judged through `resolveGraph(current, unshared.copies)`, so the one resolver owns symlink resolution, and stale or dangling sharing links surface as its errors (this closes Correctness 2).
- **Q3 / R4:** `keyAt` now sits beside `copyAt`, and no casts remain outside `paths.ts`.
- **Q4 / R2 and Correctness 1:** renames are settled depth by depth, and a target is chosen only among copies no deeper than the copy being shared, which are already final. The invariant is now stated in the banner, and the test "never shares to a copy a shallower sharing then drops" covers it.
- **Correctness 3:** a known copy whose pin no longer answers its source is asked for again (`needs`), and `staleEntriesOf` now compares entries only. The banners on both files say so.
- **Correctness 4:** `fetchedIdentityOf` now documents that a path pin is relative to the root.
- **Debt 1–5:** all addressed. `byCodeUnits` lives in `foundation/structures/sorted.ts`, the dead guard is gone, `samePin` is built on `pins`, the symlink judgement has a why-comment, and `Walk.run` returns a `Walked` result. `key-order.ts`'s private `compare` remains; it also orders bigints and undefined, so it isn't the same knowledge and can stay.

### New / remaining

1. **Spec conformance question (send it up with the 0.0.x one): the depth-settled algorithm deliberately leaves some compatible copies unshared.**
   - Proposal §Resolution says the package manager symlinks paths "whose packages are compatible to one copy at the higher version".
   - The new rule never shares a copy to a *deeper*, higher compatible copy.
   - In the old repro, `/lib/a:/lib/x`@1.4 (depth 2) and `/lib/d:/lib/c:/lib/x`@1.5 (depth 3) both stay unshared, though they are compatible.
   - That choice buys a simple, provably stable algorithm. It's a defensible spec simplification, but it should be decided, not just done. Either the proposal and spec say "to the best compatible copy no deeper than it", or the algorithm has to handle deeper targets.
2. **Test overclaims (Readability / tests are code):** the property "writes links that resolve and leave no compatible deep copies" holds only because its generator builds depth-2 graphs. At depth 3 the claim is false by design (item 1). Rename it to what it guarantees, or extend the generator to depth 3 and assert the depth-bounded rule.
3. **Seam note for the tech-lead's C3 broadcast:** the change in Correctness 3 alters K5's contract. A lock whose pin no longer answers the manifest's source now makes `resolveGraph` return `needs`, not `resolved` plus a `changed` entry. So K5's stale-lock error ("run `ista vendor`") must also be raised on `needs`, not only on `staleEntriesOf`.
4. **Nit:** in `sharing.ts` `keepsCompatible`, the `now === undefined` branch is unreachable once the graph is resolved, because every alias maps into `copies`. It is there for the types; `?? unreachable(...)` would state that.

### Root cause (re-check)
The algorithm now has one owner for symlink resolution and a stated invariant. What's left is a **spec wording gap**: "compatible to one copy at the higher version" doesn't say which copy wins when the higher version sits deeper, or behind another sharing. The implementation picked an answer. The proposal should state it, so the code and the doc carry one rule.

---

## Re-check 2 (4afbe4a56)

VERDICT: approve with debt.

> Second witness only: validate before acting.

Fast checks: `vitest run src/packages` 52/52 green, `tsc` clean, `biome ci` on the changed files clean.

### Resolved
- **Re-check item 1 (deeper higher copies left unshared):** resolved. In the first repro, `/lib/a:/lib/x`@1.4 now shares to `/lib/d:/lib/c:/lib/x`@1.5, `/lib/b:/lib/c` shares to `/lib/d:/lib/c`, and every target survives.
- **"Stable" is sound:** a stable copy has no live rival, so it is never shared, and neither are its ancestors. Live copies only shrink, so stability is monotone and targets are never dropped. The new property ("renames every copy to a copy the written graph still holds") checks exactly this.
- **Re-check item 2 (test overclaim):** the generator now reaches depth 3. But see the new item 1: the claim is still false for one shape the generator can't build.

### New

1. **CONFIRMED (correctness, minor): mutual rivalry deadlocks sharing, so compatible deep copies remain.**
   - Setup: `/lib/p` links x@1.0, and x@1.0 links y@1.9. `/lib/q` links y@1.0, and y@1.0 links x@1.9.
   - Each low copy's only rival sits under the other low copy. So no target is stable, `renamed` is `[]`, and two compatible x copies and two compatible y copies remain.
   - A valid answer exists. Share `/lib/p:/lib/x` to `/lib/q:/lib/y:/lib/x`. That drops `/lib/p:/lib/x:/lib/y`, which was the only rival of `/lib/q:/lib/y`, so the rest settles.
   - The property "leave no compatible deep copies" is therefore still an overclaim. Its generator never builds crossed libraries.
   - Repro: `/private/tmp/claude-501/-Users-arash-Projects-istalang--claude-worktrees-packages-k3/0212e1d5-4931-440a-bba6-6d7d9af958ee/scratchpad/repro2.mts`.
   - Direction (Step back, no new case): judge a candidate's stability against `live` *minus the subtree being shared*. Sharing X removes X's subtree before anything else happens, so a target that is stable in that set stays stable by the same monotonicity argument. This keeps one rule, not a special case for cycles. Then add a crossed pair to the generator.
   - Severity: the output is still valid, only under-shared, and the user can add a symlink by hand. Fix it now while the context is warm, or file it as debt.

2. **Nit (efficiency, file as debt if you like):** `nextRename` rebuilds `live`, `rivalled` and `stable` from scratch for every rename. That is roughly O(n³) per round and O(n⁴) overall. Harmless at package-graph sizes. Worth a one-line note only if graphs with hundreds of copies are expected.

### Still open from Re-check (unchanged, for the tech-lead)
- **K5 seam:** a non-answering pin now gives `needs`, so K5's stale-lock error must fire on `needs` too. This belongs in the C3 broadcast.
- **Spec wording:** the proposal's "one copy at the higher version" should state the ranking (highest version, then shallowest with the root's own mount first, then by path), so the code and the doc carry one rule.

### Root cause (re-check 2)
"Stable" is a *sufficient* condition for safety, not a complete one. It judges each target against the graph as it stands, not against the graph the rename itself produces. A greedy one-at-a-time sharer is only complete if stability is measured on the post-rename graph. That is the one-line reformulation above, with no extra cases.

---

## Re-check 3 (6941a7784)

VERDICT: approve.

> Second witness only: validate before acting.

Fast checks: `vitest run src/packages` 53/53 green, `tsc` clean, `biome ci` on the changed files clean.

- **Crossed rivals: resolved.** `repro2.mts` now gives `/lib/p:/lib/x → /lib/q:/lib/y:/lib/x`, the valid one-rename answer, and the first repro still resolves. The unit test and the random generator both cover the case.
- **Soundness holds:** a target is judged stable on `after`, which is `live` minus the subtree this rename drops. Every later rename only shrinks `live` further, so the monotonicity argument carries over unchanged. There is one rule and no special case, and the inline why-comment states it.
- **Code is clean:** `better` names the shared predicate, and the duplicate `standsFor && rank < 0` is gone.

Still carried to the tech-lead (no change in K3 needed):
- **K5 seam:** a non-answering pin gives `needs`, so K5's stale-lock error must fire on `needs` too.
- **Proposal wording:** state the sharing rank.
- **0.0.x caret question:** it is not covered here.
