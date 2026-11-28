---
description: QA of packages K6 against its acceptance, with its re-check — read when changing the package-manager commands or their tests
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, qa]
---

VERDICT: fail  (one violation; every other acceptance criterion holds)

Checked against HEAD 505af1d0d in a clean checkout (the worktree had uncommitted edits in flight that broke `npm run build` at the time: hash.ts no longer exports `vendorFolderOf`).

VIOLATIONS
1. Proposal "Commands" (`add`: "adds the link, then vendors") and criterion "Refused: ..." — a refused or failed `add` is expected to refuse, not to leave a half-applied change. Observed: `add` writes the link into `package.ista` before it resolves, so any later failure leaves the manifest linking a package that can't be vendored, and the fetched files already in `vendor/`. Every later command then fails on the unresolvable link until it is removed by hand.
   repro A (ref missing):
     git init a repo `forms` with a valid package.ista, LICENSE, hello.ista; in a project with a valid package.ista, run
     `ista add /lib/forms file:///<repo>#nope`
   observed: exit 1 ("has no tag, branch or commit 'nope'"), but package.ista now holds `"/lib/forms": Git(url: …, ref: "nope")`; no lock written.
   expected: exit 1 and package.ista byte-identical to before.
   repro B (dependency's Path link climbs out of its repo):
     dependency manifest has `"/lib/up": Source.Path(dir: "../../..")`; `ista add /lib/evil file:///<repo>#main`
   observed: exit 1, correct message ("names a folder outside its package's repository"), but package.ista keeps the `/lib/evil` link and `vendor/github.com/owner/evil@1.0.0-<hash8>/` stays on disk (fetched before the refusal).
   expected: manifest unchanged; vendor/ unchanged.
   Both are covered by failing tests (below). `update` and `remove` fail the same way only if the edit precedes a failed resolve; not probed.

CRITERIA VERIFIED (passing tests)
- add pins tag / branch / commit; no `#ref` takes the highest semver tag (not a later non-tag commit); no tag → default branch.
- update moves a branch only on update; `update <mount>` leaves other mounts' branches; a tag whose repo gained commits stays; plain `vendor` doesn't move anything.
- two forks at one version → two vendor folders.
- verify: one-byte edit; lock version ≠ manifest (both by missing folder, and when the folder is renamed to match, via "isn't <name> <version> as the lock says"); stray folder.
- remove prunes, drops Symlink links to the removed mount, `verify` clean after.
- add prints externs, and the rename warnings for sharing.
- Refused, verified: URL starting `-`, `ext::` URL, ref starting `-` (hand-written manifest + `ista add`), Git `dir` climbing `..`, fetched `name` climbing (`github.com/owner/../../../evil`), dependency `Path` climbing out of repo, symlink standing for a `.ista` source, `package.ista`, `LICENSE`, a symlink in a subfolder, and a `dir` that is itself a symlink. In every case nothing under vendor/, and `/tmp/ista-pwned` never created.

E2E TESTS ADDED (all CLI-level against local `file://` repos, no e2e suite needed)
- src/cli/commands/packages/package-security.test.ts (new): hand-written hostile links, hostile fetched packages, and the two failing atomicity tests (repro B; `leaves the manifest and vendor/ as they were when an add is refused`).
- src/cli/commands/packages/package-manager.test.ts (extended): default-branch add; missing-ref add (failing, repro A); update scope (named mount vs all, tag stays); verify agreement with manifest in a renamed folder; stray folder; remove with sharing symlinks.
Results: 37 pass, 2 fail (exactly the two atomicity tests = violation 1). Biome clean on both files.

UNCOVERED
- Network transports (ssh/https) and credentials: only `file://` tested.
- `update`/`remove` atomicity on a failed resolve.
- Incompatible-symlink error on `add`/`update` (graph unit tests only).
- Full `npm run verify` not run (per brief); tree was not buildable mid-edit by the other session.

Note: some uncommitted edits by someone else were in the worktree (hash.ts, lock.ts, project/*, vendoring/*, new package-error.ts); this report is against HEAD only.

---

## Re-check (HEAD 3daaf7501, clean tree)

VERDICT: pass

- The violation above is fixed. `syncPackages` now resolves everything in memory and writes (vendor files, lock, manifest, prune) only after every step succeeded, so a failed or refused `add`/`update`/`remove` leaves the manifest and `vendor/` untouched. This also settles the `update`/`remove` atomicity I had listed as unprobed, since all three go through the same path.
- Both previously failing tests (`leaves the manifest and vendor/ as they were when an add is refused`, `refuses a ref the repository lacks and leaves the manifest as it was`) now pass.
- `npx vitest run src/cli/commands/packages`: 3 files, 44 tests, all pass. The security file has grown with extra cases (symlink added to a vendored folder, repair of a tampered folder, pins naming a branch, local-repository transports, climbing entry paths).
- No new violations found. Uncovered items from above are unchanged (real network transports, full `npm run verify`).
