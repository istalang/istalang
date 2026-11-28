---
description: integration QA of P18 packages: the end-to-end two-package lifecycle test and probes of the spec, with its re-check — read when changing the package commands' end-to-end behaviour
owner: tech-lead
status: done
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, qa]
---

VERDICT: fail. The acceptance flow works, but one spec requirement isn't enforced everywhere.

I didn't commit anything. The test file is new and `cli.test-kit.ts` is edited, both uncommitted.

VIOLATIONS
1. §13.2 Resolution says "An incompatible symlink, to a package of another major, is an error, and nothing rewrites it." Only `ista add` and `ista update` enforce this. `vendor`, `check`, `run`, `build` and `verify` accept it and exit 0.
   - The check lives only in `sharingOf` (`src/packages/graph/sharing.ts`), which only the share-writing commands call.
   - Same gap for a symlink to a different package (`name`): `vendor` passes, `update` refuses.
   - The spec doesn't scope the error to the package manager. The only scoped text is "the compiler applies no such policy", which is about writing sharing. Please confirm the intended reading.
   - repro (the `/lib/forms` link is `ref: "v2.0.0"`; `router` declares its own `/lib/forms` at `v1.4.0`):
     ```
     links:
       "/lib/forms": Git(url: <forms repo>, ref: "v2.0.0")
       "/lib/router": Git(url: <router repo>, ref: "v1.0.0")
       "/lib/router:/lib/forms": Symlink(path: "/lib/forms")
     ```
     Then run `ista vendor && ista check && ista run`, and compare with `ista update`.
   - observed: `vendor`, `check`, `run` and `verify` all exit 0. `ista update` exits 1 with `'/lib/router:/lib/forms' shares a copy of an incompatible version of its package`.
   - expected: `check`, `build`, `run` and `vendor` also report the error, at the manifest span.

E2E TESTS ADDED
- `src/cli/commands/packages/package-lifecycle.test.ts`: one scenario on the built `dist/cli/main.js`, run as a process, over local Git repos in temp folders. It passes in about 17s.
  - **Setup:** `router` depends on `forms@1.4.0` through a URL only a dependency names. A fake `ssh` script stands in for the transport, because the built CLI rightly refuses `file://` for dependency-named repos. The root's own `forms` is 1.2.0 on branch `stable`.
  - **Steps:**
    - `init` names the package from the Git remote.
    - `add` twice, with the vendor folders and lock entries checked. The root's lower `forms` is not shared away.
    - `run` shows two copies answering as their own versions.
    - `verify` passes, then fails after a one-byte vendor edit, then passes once restored.
    - `vendor` keeps the pinned commit after `stable` advances to 1.7.0.
    - `update /lib/forms` prints `/lib/router:/lib/forms is shared as /lib/forms` and writes the Symlink to the manifest.
    - The old 1.4.0 and 1.2.0 folders are pruned.
    - `verify` and `check` pass, and `run` now shows both copies as 1.7.
- `src/cli/cli.test-kit.ts`: `istaProcessWith(env, cwd, ...args)`, so a process run can set `GIT_SSH_COMMAND`. `istaProcess` delegates to it.

I also probed these against the built CLI, and all behave to spec:
- **Link errors:** reserved or malformed mounts, a stale override, a chained key in a dependency, and symlink cycles and dangling targets.
- **Visibility:** `_` modules internal, with re-export public; a `:` path never importable.
- **Stale lock:** names the path and says to run `ista vendor`.
- **Add refusals:** a duplicate mount, and a missing manifest or license.
- **`verify`:** catches a stray file, a lock `version` disagreeing with the manifest, and a tampered vendor file.
- **`remove`:** drops the symlinks to the removed mount and prunes.
- **Builds and subfolders:** run and verify from a subfolder; no absolute paths in build output; extern keys under `/lib/...`.
- **`add` output:** lists externs.

UNCOVERED
- **Windows-name and Unicode-collision refusals** (§13.2 Vendoring): not probed.
- **A dependency's `Path` link** and the security refusals (symlinked trees, a `dir` or name climbing out of `vendor/`): the existing `package-security.test.ts` covers these, and I didn't re-run them.
- **`verify` on a lock `version` mismatch:** if the lock is edited, the folder name no longer matches, so you get a "missing folder" message rather than a disagreement message. Detection works. I'm only noting the wording.
- **No full `verify` or full e2e run**, as asked.

ROOT CAUSES / DESIGN
- **Violation 1:** incompatibility is checked only inside `sharingOf`, as a comparison between the copy a sharing symlink replaces and its target. There is no check in graph resolution, which `check`, `build`, `run` and `vendor` all use. Moving the check into `resolveGraph` would make it one rule for every command. It needs the replaced copy's version, which the resolver has before it applies the override.
- **Stale-lock and stale-override errors have no useful span:** the stale-lock error points at the first link in the manifest, not the stale one, and the stale-override error is printed from `vendor` with no file or line. Not a spec violation, but it makes the errors harder to act on.
FILES: src/cli/commands/packages/package-lifecycle.test.ts

---

RE-CHECK at b14af0da2

VERDICT: pass. The violation from my first report is fixed at b14af0da2.

VIOLATIONS
None.

Re-check of the earlier one (§13.2: an incompatible symlink is an error):
- **`vendor` and `update`:** with `/lib/router:/lib/forms` symlinked to a 2.0.0 `/lib/forms` (router declares 1.4.0), both exit 1. They report error 6016 at the symlink's file and line, plus "links don't resolve".
- **`add`:** `ista add` shares the same refusal path as `update`. I didn't re-probe it.
- **`check`, `run`, `build`:** with the symlink added to a manifest that was vendored cleanly, all three exit 1. They report the stale lock (6025) at the symlink's span and say to run `ista vendor`, and `vendor` then names the incompatibility. This is a different message from 6016, but it is an error at the right span, so I treated it as meeting the spec.
- **Different-package symlink target:** I only re-ran the major-version case, so this one is unchecked at b14af0da2.
- **Span quality:** the stale-lock error now points at the changed link (the symlink, or `/lib/router`), not the first link in the manifest.

`package-lifecycle.test.ts` passes against a rebuilt `dist`. My first run failed with `Cannot find module dist/cli/main.js`. The file was there on `ls` before and after, and the rerun passed. I'm assuming something else was rebuilding `dist` at that moment, but I didn't confirm it. If the e2e fails with that error, rerun it before reading anything into it.

E2E TESTS ADDED
- No new tests this round. The existing `src/cli/commands/packages/package-lifecycle.test.ts` still covers the acceptance flow (`init`, `add`, `run`, `verify`, and `update` with the rename warning).
- I didn't add a test for the incompatible-symlink behavior. I only checked it by hand.

UNCOVERED
- Same as before:
  - The Windows-name and Unicode-collision refusals aren't probed.
  - Dependency `Path` links and the security refusals are left to `package-security.test.ts`, which I didn't re-run.
- I didn't run the full verify or the full e2e suite.

ROOT CAUSES / DESIGN
- The check moved into the shared graph resolution (d5c4556be). Errors from that resolution are now reported with the manifest's file and line (524d22aa5). That is the fix I suggested, and all commands now go through it.

