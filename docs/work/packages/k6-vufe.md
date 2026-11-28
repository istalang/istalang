---
description: security review of packages K6 (git transports, fetched trees, vendor trust, hashing) with its re-check — read before changing fetching, vendoring or the git allow-list
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, security]
---

REVIEW: phase K6 (security), diff 4c7349ef3..HEAD
VERDICT: changes required

This is a second opinion. Check each point yourself and decide for yourself; it is not an instruction.

What already holds: `git` runs with no shell. Commits are read from a bare repo, never checked out (so no hooks, filters or symlinks on disk). `stagedPath` refuses `..`, `.`, empty parts and `\`. The package name is checked segment by segment and the version must be semver, so `vendorFolderOf` can't climb out of `vendor/`. Leading `-` is refused on the URL and the ref.

## QUALITY — must fix

1. **Single source of truth / DRY: three walks each decide what "a package's files" are, and they disagree. `ista verify` can be bypassed.** (verified)
   - At add time the hash comes from git tree entries (`package-files.ts`). `verify` hashes what `readdirSync({recursive})` reports as `isFile()` (`vendor-folders.ts` `vendoredFiles`). The compiler loads what `globSync` matches (`project/project.ts` `scanned`).
   - Probe, in a folder with `a.ista`, `b.ista -> ../outside/evil.ista` and `linked -> ../outside`:
     - hashed = `[a.ista, linked/evil.ista]`
     - loaded = `[a.ista, b.ista]`
   - Scenario: a PR adds a symlinked `.ista` to `vendor/<pkg>/`. The hash is unchanged, so `verify` passes in CI, and the compiler loads the linked code. The check exists to catch exactly this kind of hand edit to vendored code.
   - Fix (simpler, not more code): one function lists a package folder's vendored files, and add-time hashing, `verify` and pruning all use it. At add time, hash the staged folder through that function, not the blobs. In that walk, refuse any entry under `vendor/` that is not a regular file or directory.
   - cost if unfixed: the integrity check means nothing.

2. **Lock integrity: an existing folder is trusted because of its name, which carries only 32 bits of hash.** (`vendorStaged` `existsSync → return`; `Fetcher.#fetch` `vendoredFiles(...) === undefined`)
   - A manifest's `name` is not tied to its URL, so any package can call itself `github.com/popular/lib`.
   - Matching an 8-hex hash prefix is a ~2^32 search, which takes minutes. A planted package that does so owns the folder of a legitimate package added later, and the sync never looks inside it.
   - The same rule means `ista vendor` can never repair a folder that `verify` reports as "differs".
   - Fix: when the folder exists, compare its hash (through the one walk from #1) with the fetched hash, and replace or refuse on a mismatch. That makes the folder's name an index, not the proof of its content.

3. **Allow-list, not deny-list, for git transports** (`git.ts` `remoteOf`, `git()`).
   - `hasScheme` lets any `<scheme>://` through. For a scheme git doesn't build in, git runs the installed `git-remote-<scheme>` helper with an address the attacker chose (hg, gcrypt, s3, codecommit, …). Git's default policy for those is "user", which allows them because `GIT_PROTOCOL_FROM_USER` is unset.
   - `ext::` is caught by a string check. `transport::addr` is harmless only by accident: it gets `https://` prefixed in front of it.
   - Fix: let git enforce the list: `-c protocol.allow=never -c protocol.https.allow=always -c protocol.ssh.allow=always`. Pass `file` in at the composition root for the tests, so a dependency's manifest can't make the victim's git read local repos. This also covers redirects, and deletes the `ext` string check (Contain complexity, one mechanism).

4. **Normalize at construction: the lock's `Pinned.Git` fields are not validated** (`schema/codec.ts` `pinnedOf`).
   - `commit` and `hash` can be any string, `url`/`ref`/`dir` too.
   - A lock with `commit: "main"` turns a pin into a moving branch: `pinnedCommit` returns `"main"`, and `fetchCommit` resolves it.
   - On a refetch, the hash the lock records is never compared with the fetched one. It is rewritten silently, so the lock pins nothing about content.
   - Fix: the codec requires 40-hex `commit` and 64-hex `hash`, and a `dir` passing `repositoryFolderOf`, as the manifest side already does. A refetch of a pinned copy that isn't refreshed must match the locked hash, or it is refused.

5. **What is hashed is not what is on disk** (`package-files.ts`; same root cause as #1).
   - On case-insensitive APFS/NTFS, tree entries `A.ista`/`a.ista` or `Lib/`/`lib/` overwrite each other when staged, but both are hashed.
   - `stagedOnly` can delete a kept file through case folding.
   - Result: the vendored content differs from both the lock hash and what reviewers see on the forge.
   - Hashing the staged folder (#1) removes this case without a special check.

## QUALITY — filed as debt
(No tracker write: I review only. Suzo, please file these, or tell me to.)

6. `-C <tmp>` does not override an inherited `GIT_DIR`/`GIT_WORK_TREE`/`GIT_INDEX_FILE`. If ista runs from a git hook, `init`/`fetch` act on the user's repo. Use `--git-dir=<tmp>`, or clear those variables in `git()`.
7. `vendoredFolders` follows symlinked directories (readdir `recursive` does, as the probe above shows). Prune's `rmSync` can then delete folders outside `vendor/` through a link committed there. #1's walk, refusing links, fixes this.
8. Resource bounds:
   - One `cat-file --batch` holds every blob in a 1 GiB buffer.
   - The fallback `+refs/*:refs/fetched/*` downloads full history of every ref (GitHub's `refs/pull/*` included), and it runs after any failure, network failures too.
   - Narrow the fallback to `refs/heads/* refs/tags/*` and stream or limit the blob reads.
9. Terminal escape injection: URLs and refs from dependency manifests, and git's stderr, are printed raw. Strip control characters at the one reporting edge.
10. Question: should git be allowed to prompt for credentials (`GIT_TERMINAL_PROMPT`) on a host that a *dependency's* manifest named? That is a phishing surface.
11. Question: is Windows a target? `stagedPath` allows `:`, reserved names (`con.ista`) and trailing dots/spaces.

## CORRECTNESS

1. `syncPackages` writes `package.ista` (`editLinks`) before it resolves. When a fetch fails or is refused (a symlink, say), `ista add` exits 1 but the new link stays in the manifest. That contradicts the banner's promise that a failed edit leaves the file as it was. Resolve against the edited manifest in memory, and write once everything has succeeded.
2. Acceptance gap: nothing tests "a fetched path climbing out of `vendor/`". A crafted tree via `git hash-object -t tree --literally` would exercise `stagedPath`.
3. `verify` hashes every file in the folder, so a Finder `.DS_Store` fails it. #1's single walk, which applies the vendored-set rule, removes this.

## ROOT CAUSE

"The package" is not one concept with one home. Three representations stand for one fact: git tree entries, a `readdir` listing and a glob listing. On top of that, a folder name stands in for its content, and a lock field stands in for a validated pin. Each security gap above is one of these copies drifting from the others.

Make a single vendored-file walk the definition. Hash only what it returns, compare hashes where the code now trusts names, and validate the pins at decode. Most of #1, #2, #4, #5, #7 and C3 then disappear without new checks.

Second root cause: the git surface is guarded by a deny-list, which the code itself must keep up to date. Git's protocol allow-list is the mechanism git already provides for this.

## ARCHITECTURE DOC
Still accurate for this scope. Once #1/#3 land, state in `docs/arch` (packages) the trust boundary:
- what is checked at the git boundary;
- that the vendored-file walk is the single definition of a package's content.

---

# Re-check (78e73e09f, 3daaf7501)

VERDICT: approve with debt

This is still a second opinion. Check each point yourself.

## Resolved
- **#1 verify bypass:** fixed. `packageFilesIn` is now the one walk, used when hashing at fetch, in `verify` and in `vendorPackage`. It refuses links with an `lstat` walk that doesn't follow them, and the selection is `findSources`' own rule. The test "verify refuses a symbolic link added to a vendored folder" covers it.
- **#2 trusting a folder by name:** fixed. `vendoredKnown` and `Fetcher` compare `vendoredHash` with the hash in the lock or the fetched hash, and `vendorPackage` rewrites on a mismatch, so `ista vendor` now repairs (tested).
- **#3 transports:** fixed. git now enforces `protocol.allow=never` plus https/ssh, and `file` only for links the root wrote or under the test seam. The `ext` string check is gone.
- **#4 lock pins:** fixed. The codec requires 40-hex `commit`, 64-hex `hash` and a checked `dir`. A refetched pin must reproduce the locked hash (tested: `commit: "main"` is refused).
- **#5 hash vs disk:** fixed. The hash is taken from the staged folder.
- **#6 `GIT_DIR`:** fixed with `--git-dir`.
- **#7 prune following links:** fixed. `vendoredFolders` walks with dirents only.
- **#8 resource bounds:** partly fixed. The fallback is narrowed to heads/tags and runs only on "unserved commit" errors. The single 1 GiB `cat-file` buffer remains, which is acceptable as debt.
- **#9 terminal escapes:** fixed for errors (`printable` at the one reporting edge).
- **#10 credential prompts:** `GIT_TERMINAL_PROMPT=0` for hosts a dependency names.
- **#11 Windows names:** mostly covered. `plainParts` now refuses `<>:"|?*\`, control characters and trailing dots or spaces. Reserved device names (`con.ista`, `nul`) still pass. That matters only if Windows is a target.
- **Correctness 1 (edit left behind on failure):** fixed. `writeOutcome` writes once, after success (tested).
- **Correctness 2 (no climbing-path test):** fixed with a literal crafted tree.
- **Correctness 3 (`.DS_Store`):** fixed through the vendored-set walk.

## Remaining (debt; please file)
1. **Contain complexity / portability: case- and normalization-folding still decides content per platform.**
   - When a package has `A.ista` and `a.ista`, or two names differing only in Unicode normalization, staging it on APFS gives one file and on ext4 two.
   - The lock made on macOS then fails a refetch on Linux CI with "no longer gives the content the lock recorded".
   - Integrity holds; determinism doesn't. One check in `stagedPackage` deletes the case entirely: refuse two candidate paths equal under NFC + case-fold.
2. **Trust keyed by link site, not by where the URL came from** (`resolve.ts` `writtenByRoot: site.writtenIn === rootCopy`).
   - A dependency's `Path` link is turned into `Git(url: <parent's url>)`.
   - If the root wrote that parent as `file://…`, the parent is fetched, but its own sibling folder is refused, because the site is the dependency's.
   - A strange choice, maybe load-bearing, so this is a question: should a URL inherited from the parent pin inherit the parent's trust?
3. **Seam for K5:** the loader of vendored packages must load exactly `packageFilesIn`'s set, ideally by calling it. Otherwise "the hash states the files the compiler loads" holds only for the verify side. Check this at the K5 merge.
4. Nit, No double standards: `localRepositories?: boolean` sits on the production `CliEnvironment`, and two callers each repeat `?? false`. Make it required, set once at the CLI's composition root, and the default has one home.
5. Residual, assumes the root repo is trusted: a `vendor/` that is itself a symlink, or a symlinked parent such as `vendor/github.com`, is still written through by `mkdirSync`/`rename`. This only matters for a malicious root repo, so it is low.
6. The single `cat-file --batch` holds all blobs in one buffer of up to 1 GiB.

## ROOT CAUSE (re-check)
The earlier root cause is resolved: a package's content now has one definition, `packageFilesIn`, and names are indexes, not proof. What is left (#1) is the same idea one level down. A path is part of the content's identity, so it needs one canonical form, normalized at construction (the paths `stagedPackage` admits), not whatever the host file system makes of it.
