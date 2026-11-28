---
description: QA report of packages K3 (pure package graph, sharing, hash) — read when changing src/packages/ graph or sharing
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, qa]
---

# K3 QA — package graph (pkg18k3-dizu)

Checks run: `npx vitest run src/packages` (46 pass), `npm run typecheck` (clean), `biome ci src/packages` (clean). No e2e: K3 is pure library, no CLI surface.

VERDICT: fail (3 spec deviations, all small; everything else in the acceptance list holds)

## VIOLATIONS

1. Resolution, "Sharing renames": "A symlink whose target has become incompatible (1.x against 2.x) is an error". Compatible = same name, same major (spec definition is symmetric). `sharingOf` also errors on a same-major *downgrade*: a root symlink from a 1.7 copy to a 1.4 copy.
   repro:    `node /private/tmp/claude-501/-Users-arash-Projects-istalang/c3797cac-767a-412d-b4a2-a702e28642a4/scratchpad/k3-repro-downgrade.ts` (line A)
   observed: `{"kind":"invalid","errors":[{"kind":"incompatibleSymlink", key "/lib/q:/lib/forms"}]}` for `/lib/q:/lib/forms` (forms 1.7.0) → `/lib/p:/lib/forms` (forms 1.4.0)
   expected: accepted, as the two are the same name and major. Alternatively the spec should say a symlink must not lower the version.
   Cause: `sharing.ts:standsFor` (used for the check) also holds the "at least as high" rule.

2. Manifest `version` check: "`version` that isn't semver" is the error, so `1.0.0+build.5`, valid semver, must be accepted. `versionOf` refuses it.
   repro:    same script, line C
   observed: `undefined`
   expected: `'1.0.0+build.5'`
   Cause: `manifest.ts:versionOf` tests `valid(text) === text`, and node-semver's `valid` drops the `+build` part. This is the K3-owned name/version builder; K4 validation reuses it.

3. Resolution, sharing compatibility: "the same major (for 0.x, the same minor)". 0.0.3 and 0.0.4 share major 0 and minor 0, but are not shared.
   repro:    same script, line B
   observed: `{"kind":"shared","links":{},"renamed":[]}`
   expected: one `renamed` entry, per the spec's words. If caret semantics for 0.0.x were meant, the spec should say so.
   Cause: `satisfies(v, ^x)` follows npm caret, where `^0.0.3` accepts exactly 0.0.3. Rated an ambiguity ("by caret rules" vs "for 0.x, the same minor"), listed here because the code picked one reading silently.

## AMBIGUITIES (spec fix, not resolved by me)

- A. "`add` and `update` print every renamed path." `renamed` lists only the symlinked copy (`/lib/p:/lib/forms` → `/lib/q:/lib/forms`). Copies beneath it (`/lib/p:/lib/forms:/lib/util`) also change identity or vanish, and are not listed. Does "every renamed path" include descendants?
- B. "That copy is the root's own mount when it has one." When the root's own mount is at a lower compatible version than a deep copy (root forms 1.5, deep 1.4 and 1.7), the root's mount stays a separate copy and the deep copies share the 1.7 one. The root mount is never shared away, which the spec doesn't say.
- C. Does a chained override whose path passes through a symlink name "a link that exists"? Implemented as stale (tested). The spec doesn't say.
- D. "Segments ... This holds wherever a path is written: ... link keys". `.`/`..` segments in link keys and symlink targets are refused as malformed. The spec reads either way.

## E2E / TESTS ADDED (no e2e; all behaviour tests in `src/packages`, fast)

- `graph.test.ts`:
  - symlink to itself;
  - a cycle inside a dependency's namespace;
  - one error when other links lead into a cycle;
  - `needs` asks for the root's override source, never the replaced one;
  - known copies the links never reach are ignored;
  - an invalid graph is not masked by `needs`;
  - overrides chain through an overridden copy at depth 3;
  - trailing-slash keys give the same copies;
  - an override below a symlinked path is stale.
- `hash.test.ts`: `contentHash` equals an independent `node:crypto` restatement of the framing, as an example (U+FF5E vs U+1F600, where UTF-8 byte order and UTF-16 order differ) and as a property.
- `sharing.test.ts`:
  - same-name only (a different package at a compatible version is not shared);
  - property over random roots: order-independent, the written links resolve, no compatible deep copy remains, and sharing is a fixed point (judged again on its own output it renames nothing and gives the same links).

Per the brief, tests for violations 1–3 were not added: they would be red until the fix. Their repro is the script above.

## UNCOVERED

- Mapping `GraphError` to diagnostics at spans, and `reservedRoot` as a graph error (design lists it; the implementation rejects at `linkKeyOf`, so K4 maps it): K4 scope.
- Dependency `Path` links pinned as Git at the same commit: the driver's job (K5/K6); the graph takes `known` as given.
- `vendorFolderOf` for a name with subfolders is tested by the existing test only for the plain path.

## ROOT CAUSES / DESIGN

- Violations 1 and 3 share one root: `standsFor` has two jobs. It is "may candidate replace copy" (needs the higher version) and "are these two compatible" (spec: symmetric). Splitting them into `compatible(a, b)` (name, major or 0.x minor) and `stands for` (compatible and at least as high) lets the symlink check use the first and the renaming the second. Whether 0.0.x is "minor" or "patch" then lives in `compatible` alone.
- Violation 2: the canonical-spelling check is good for stripping `v` and spaces, but `valid` also normalizes away build metadata. Using `parse(text)?.version` with the build kept, or `valid(text, {…}) === text` after taking out `+…`, fixes it. Beware: a `+` in a version lands in `vendor/<name>@<version>-<hash8>`, and `+` is fine in folder names. Ambiguity: two versions differing only in build compare equal under semver (no ordering effect on sharing, as the version is only compared by caret).
- Design is otherwise sound: sorted outputs and one resolver for both drivers show up in the determinism properties, which held over random registries.

## Re-check (commit 70b16cbda)

Checks: `npx vitest run src/packages` 50 pass, typecheck clean, `biome ci src/packages src/foundation` clean. My tests all still pass against the rewritten `sharingOf` (order independence, resolves, no compatible deep copy at one depth, fixed point).

VERDICT: fail (one remaining deviation, new with the rewrite)

- Violation 1 (same-major downgrade): fixed. Repro line A now gives `shared`, `renamed: []`.
- Violation 2 (build metadata): fixed. Line C gives `1.0.0+build.5`.
- Violation 3 (0.0.x): kept as caret, reported up as a wording question. It stays an open ambiguity, not a defect.
- `needs` for a known copy whose pin no longer answers its link: confirmed (`k3-recheck.ts` line F → `needs`). A dangling written sharing symlink now propagates `danglingSymlink` (line E).

NEW VIOLATION 4. Resolution, "The package manager writes the sharing": paths whose packages are compatible get symlinked "to one copy at the higher version". `sharingOf` now never shares a copy to a higher compatible copy that sits deeper than it (by design, per its banner).
   repro:    `node /private/tmp/claude-501/-Users-arash-Projects-istalang/c3797cac-767a-412d-b4a2-a702e28642a4/scratchpad/k3-recheck.ts` (line D). Root links `/lib/p` (p links forms 1.4.0) and `/lib/q` (q links mid, mid links forms 1.7.0).
   observed: `{"kind":"shared","links":{},"renamed":[]}`. `/lib/p:/lib/forms` (1.4.0) and `/lib/q:/lib/mid:/lib/forms` (1.7.0) stay two copies, and running it again changes nothing.
   expected: `/lib/p:/lib/forms` → `/lib/q:/lib/mid:/lib/forms`, one entry in `renamed`.
   Cause: settling depth by depth limits targets to copies "no deeper than the shared one". It avoids a choice being undone, and trades away completeness. If the limit is intended, the spec needs a rule such as "shares only with copies at the same or lower depth". Otherwise the target choice must see deeper copies, for example by iterating to a fixed point on the shared graph.
   Test not added (it would be red). Note my "no compatible deep copy remains" property only generates depth-2 libraries, so it can't see this.

## Re-check 2 (commit 4afbe4a56)

Checks: `npx vitest run src/packages` 52 pass, typecheck clean, `biome ci src/packages src/foundation` clean.

VERDICT: pass (violations 1, 2 and 4 fixed; 0.0.x stays the open spec-wording question)

- Violation 4: `k3-recheck.ts` line D now renames `/lib/p:/lib/forms` → `/lib/q:/lib/mid:/lib/forms`.
- Violations 1 and 2 (lines A, C of `k3-repro-downgrade.ts`) still fixed.
- Extra probe `k3-recheck2.ts` (a shallower sharing drops the deeper higher copy): p:forms 1.4, q:mid 1.0 (forms 1.7), s:mid 1.2 (forms 1.5). Result: `q:mid` → `s:mid`, and `p:forms` → `s:mid:forms` (1.5), never the dropped `q:mid:forms` (1.7). The written links resolve, and judged again they rename nothing. The implementer's tests (lines 141 and 147) cover both of my cases, so I added no duplicate.

## Re-check 3 (commit 6941a7784)

Checks: `npx vitest run src/packages` 53 pass, typecheck clean, `biome ci src/packages src/foundation` clean. Earlier repros (`k3-repro-downgrade.ts`, `k3-recheck.ts`, `k3-recheck2.ts`) unchanged and still correct.

VERDICT: pass

Extra probe `k3-recheck3.ts` (crossed rivals: p's `m` 1.0.0 holds forms 1.7.0, q's `m` 1.1.0 holds forms 1.4.0): one rename, `/lib/p:/lib/m` → `/lib/q:/lib/m`. It terminates, the written links resolve, and judged again it renames nothing. 0.0.x stays the open spec-wording question.
