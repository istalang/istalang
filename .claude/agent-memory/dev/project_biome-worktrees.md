---
name: biome-worktrees
description: worktree node_modules pitfalls — symlink makes biome false-clean; a clone needs .bin/ista linked, no nested node_modules, no cloned .vite caches
metadata:
  type: project
---

In a worktree whose `node_modules` is a symlink to the main checkout's, biome resolves no modules and infers no types, so `noUnresolvedImports` and type-aware rules (`noUnnecessaryConditions`) pass silently. Two such errors sat latent on main for ~150 commits until found 2026-11-10 (fixed in ea3d8ac1).

**Why:** forks run in worktrees with symlinked `node_modules` (never `npm ci` there).
**How to apply:** before a phase's report, replace the symlink with an APFS clone (`rm node_modules && cp -cR <main>/node_modules node_modules`) and run `./node_modules/.bin/biome ci --colors=off` (here `npx biome ci` gets rewritten by the output hook and fails asking for a `ci` package); say so in fork context. Restore the symlink afterwards. See [[test-iteration]].

**Clone pitfalls (2026-12-14, js-minify):** a cloned `node_modules` (1) lacks `.bin/ista` → npm scripts (`build:forms`, FormBuilder `sample.test.ts`) run the MAIN checkout's `ista` against the worktree's runtime, a mismatch that crashed forms at `D[cl.dictionary]`; link `node_modules/.bin/ista -> ../istalang/dist/cli/main.js`. (2) `cp -cR src node_modules` onto an existing dir nests `node_modules/node_modules` (duplicate React); `rm -rf` first. (3) clear cloned `node_modules/.vite` and `.cache` prebundles. A false "failure on main" cost a cross-task round trip; compare the Definition hash in a built module to tell builds apart.
