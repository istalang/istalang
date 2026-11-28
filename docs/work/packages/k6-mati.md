---
description: cold phase review of packages K6 (package manager: fetch, vendor, lock, add/remove/update/verify) with its re-check — read when changing cli/commands/packages/ or the manifest edits
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, review]
---

REVIEW: phase K6 (packages, diff 4c7349ef3..505af1d0d)
VERDICT: changes required (small, cheap now)

This is a second opinion to check against the code, not an instruction. Validate each point yourself and decide.

The structural commits (span edits into `foundation/text`, `topLevelConstant` into syntax) are clean moves. Some things are good and should stay: the one fetch-and-resolve driver over `resolveGraph`; reading objects from a bare repository without ever checking out; the vendored file set taken from the scan's own `findSources` rule rather than a second copy of it; the read-back check before `package.ista` is written; the `-c protocol.ext.allow=never` defence in depth.

## QUALITY — must fix

1. **No punning, one representation per meaning (AGENTS.md); No double standards.** Failure has four shapes in this one feature:
   - `string`: `LinkChange | string`, `KnownCopy | string`, `gitSourceOf` returns a string.
   - `ExitCode` (a number): `RootPackage | ExitCode`.
   - A kind union: `Resolved.failed`, `LinkEdits.byHand`.
   - A thrown `GitError`.

   Code then tells them apart with `typeof x === 'string' / 'number' / 'object'`. Look at `sync.ts` `syncPackages`, `shared` (it returns `{root,graph} | string | ExitCode`), `editLinks`, then `resolve.ts` `Fetcher.copyOf`, and `add.ts` `links` / `gitSourceOf`. `GitError` is turned into a string in two places (`add.ts` `gitSourceOf`, `Fetcher.copyOf`). That breaks DRY, and it is the reason the strings exist at all.
   - Fix (simplify): throw one error type with an exit code (`PackageError(message, code)`, with `GitError` as one kind of it). Catch it once, at `syncPackages` and at `verify`, the CLI boundary. Every `| string` and `| ExitCode` and every typeof branch goes away. `shared`, `editLinks`, `rootPackage`, `copyOf` and `gitSourceOf` become straight-line code.
   - cost if unfixed: every new command or failure mode adds another typeof arm. The flow can't be read locally.

2. **DRY / Step back: one derivation, repeated narrowing.**
   - `vendorFolderOf` takes only `Locked & { source: PinnedGit }`. So every caller re-narrows with `locked.source.kind === 'git' ? vendorFolderOf({ ...locked, source: locked.source }) : …`. This appears at `sync.ts` (kept set, `listExterns`), `resolve.ts` `vendoredKnown`, and `verify.ts`.
   - `vendoredKnown` also writes the derivation "where a copy lies on disk" inline: the vendor folder for git, `dir` for a path.
   - Fix: give it one home in `packages/hash.ts`. Either a type guard `isFetched(locked): locked is Locked & {source: PinnedGit}`, or `folderOf(locked): string` covering both kinds. Then call it.
   - cost if unfixed: the next consumer (the K5 loader reads `vendor/` by lock) makes a fifth copy.

3. **DRY: `sync.ts` `sameSource` restates `lock.ts` `pins`.** Both compare url/ref/dir for git and dir for path. `sameSource` is `pins` plus symlink.
   - Fix: give source equality one home beside `Source` in `manifest.ts`, and build `pins` on it, comparing the pin's projected source. Then `sharingChange` imports it.
   - cost if unfixed: when a field is added to `Source` (for example a subdir or a rev kind), one of the two will be forgotten.

4. **Single source of truth / clear intent: `vendoredFiles(root, folder) === undefined` is used as an "is it vendored" probe.** It appears in `resolve.ts` `vendoredKnown` and in `Fetcher.#fetch`. It reads every byte of every vendored file only to test that a folder exists, and that happens for every locked copy on every `add`/`vendor`/`update`.
   - Fix: add `isVendored(root, folder)` (an `existsSync`). Keep `vendoredFiles` for `verify`.

5. **Single source of truth: `editLinks` reads the manifest twice and parses it a second time.**
   - `readFileSync` gives `text`, and a separate `loadProject` gives the `tree`. `rootPackage` already compiled the same file through `readManifest`.
   - `linkEdits(tree, text, change)` takes the text and the tree separately, even though the tree holds its source (`tree.source`). Two inputs can disagree.
   - Fix: `linkEdits(tree, change)`, reading the text from `tree.source`, and one read and compile of the manifest per command.

## QUALITY — filed as debt

1. Vendoring lives in `cli/commands/packages/vendoring/`, but design.md's ownership table puts it in `project/vendor/`. The name `vendor/` has three homes: `hash.ts`, `project.ts` `excludedDirectories`, and `vendor-folders.ts` `vendorFolderName`. K5's loader reads `vendor/` too. → **Q160** (added to docs/work/tracker.md in this worktree, uncommitted. Commit it with the fixes.)

## Questions (possibly load-bearing, not defects)

- **Unplanned scope in the feat commit.** `graph.ts` now resolves a dependency's `Path` links against its parent's pin (`withinParent`). There is also folder normal form (`packages/folders.ts`, the codec's `checked(... invalidFolder)`) and the codes 6021/6022. None of this is in K6's scope line, and K3/K4 own those files. Was it raised with the tech-lead? Either way, it is a behaviour change to the graph and deserves its own commit (B.5) rather than riding inside "add the package manager".
- **`withinParent` writes the parent's commit into `ref`** (`{ kind:'git', url, ref: parent.commit, dir }`). That puns ref and commit, so the lock records a commit where a ref belongs. A pinned-commit variant, or deriving it at lock time, would keep "ref" meaning what the manifest wrote. Is that intended?
- **`defaultRefOf` picks prerelease tags.** `rsort` ranks `v2.0.0-rc.1` above `v1.9.0`, so `add` without `#ref` would pin an RC. Proposal line 279 says "latest semver tag"; Cargo and npm both mean the latest stable. The `null` filter on `byVersion.keys()` and `byVersion.get(latest) ?? latest` are dead: both are already narrowed.
- **The `tsm.json` diff removes unrelated root entries** (`formatter/format.ts`, `project/project-files.ts`, the three `packages/*.ts` roots). They are replaced by the `src/packages` unit. Confirm the first two were meant to go.

## CORRECTNESS

1. **Security, robustness over a blocklist (`git.ts` `remoteOf`).** Only `ext::` is refused. Any other `<helper>::` transport, and `file://`, reaches `git` from a manifest someone else wrote. A transitive dependency naming `file:///home/u/private-repo` gets vendored into the project and committed. An allow-list (`-c protocol.allow=never -c protocol.https.allow=always -c protocol.ssh.allow=always -c protocol.git.allow=always`, plus `file` only for the root's own `add`, or under a test flag) states the rule once and drops the string checks.
2. **Weak tests (the acceptance criteria are only nominally covered):**
   - The `verify` "lock version disagrees" case: editing the lock's `version` also changes `vendorFolderOf`. So the failure comes from "missing" plus "locked by no entry", and the name/version check in `problemsOf` never runs. The test asserts only `code === 1`.
   - The "URL starting with `-`" case: commander probably rejects `--upload-pack=…` as an unknown option before `remoteOf` runs (`expect(code).not.toBe(0)`). Pass it after `--`, and assert the message.
   - Climbing out of `vendor/` / `stagedPath` has no test. The graph test covers `pathOutsideRepository` only.
3. `fetchCommit`'s bare `catch {}` around the by-name fetch retries with a full `+refs/*` fetch on any failure, network errors included. The error the user sees is then the second fetch's, and on a large repository the retry is slow. Narrow the retry, or say why it is broad.

## Nits

- `manifest-edits.ts` `lineEnd` mirrors `foundation/text/line-map.ts` `lineStartAt` and belongs beside it.
- `relative(…).split(sep).join('/')` appears three times (`vendor-folders.ts` ×2, `package-files.ts`), with a fourth in `file-loader.ts`. One `posixRelative` helper would do.
- `codec.ts` `localFolderOf` only forwards to `joinedFolder('', dir)`.

## Root causes

- **No error channel was designed for the CLI-side package manager.** Each function picked whatever return shape was at hand, and the typeof dispatch and duplicate GitError→string conversions follow from that (findings 1 and 3 above). One thrown error type with one catch at the command boundary is the same pattern as `verify`/`check`.
- **The lock model leaves "fetched vs local" for consumers to rediscover.** `Locked.source` is a union, and the derived facts every consumer needs (its folder on disk, whether it is fetched) have no constructor-side home. So each caller narrows by hand (finding 2). This violates "normalize at construction" and "derive in one place".
- **Placement followed depcruise convenience rather than the design's ownership.** Everything was put under `cli/` because `sync.ts` needs the compiler and formatter. But the I/O halves (git, staging, `vendor/`) don't, and K5 needs them.

## ARCHITECTURE DOC

Accurate for what shipped. If Q160 moves the vendoring, the `cli/` and `project/` lines change with it. The `packages/` line should also mention that the graph now reads dependency `Path` links against the parent's pin (it does, briefly). That is fine.

---

# Re-check (4c7349ef3..3daaf7501, 4 commits)

VERDICT: **approve** (with the nits below, all optional).
This is a second opinion; validate before acting.

Checked: package tests pass (13 files, 125 tests); `biome ci` on the touched folders is clean.

## Earlier findings: status
1. Error channel: **fixed.** `PackageError` carries the exit code and a diagnostics program, and is reported once in `reportingPackageErrors`; every `| string` / `| ExitCode` / typeof branch is gone. Stripping control characters at the one sink is a good addition.
2. Narrowing dance: **fixed.** `packageFolderOf(Locked)` covers both kinds.
3. `sameSource` vs `pins`: **fixed.** `sameSource` has one home in `lock.ts`, and `pins` is built on it.
4. Existence probe: **fixed.** `isVendored` checks existence, `vendoredHash` compares hashes, and a folder is now trusted by its content rather than its name. That is stronger than I asked.
5. Double read: **fixed.** `RootPackage` keeps the program, and `linkEdits(tree, change)` reads `tree.source`.
- Transports: **fixed** with git's protocol allow-list, file:// only for the root's links, and no credential prompt for a dependency's host. Narrowing the retry on `unservedCommit` is also done.
- Tests: **fixed.** `package-security.test.ts` drives the `-`-prefixed URL and ref through a hand-written manifest, so commander never sees them. It also covers the tree climb, the vendor climb and symlinks, and the version check runs in a renamed folder.
- Q160: **withdrawn.** `vendorFolderName` is the one home, and the placement passes the cohesion check. The answers on the Path-link amendment, `ref` holding the parent commit, and tsm.json are accepted.

## Nits (optional)
1. DRY: the full commit name `/^[0-9a-f]{40}$/` is spelled twice, in `git.ts` `fullCommitName` and `codec.ts` `fullCommit`. One rule, one home: an `isFullCommit` in `packages/lock.ts` that both import.
2. `verify.ts` keeps the old dance, `{ ...locked, source: locked.source }` with `Locked & { source: PinnedGit }`, only to reach `.hash`. Now that `packageFolderOf` takes any `Locked`, `problemsOf(root, copy, locked, hash)` or an inline git check is enough.
3. A folder is hashed up to three times in one command: in `vendoredKnown`, in `Fetcher.#fetch`, and again in `vendorPackage`, each reading every file. `vendorPackage` could trust the pending list that `writeOutcome` already filtered.
4. `join(root, ...folder.split('/'))` appears 4× in `vendor-folders.ts`, while `verify.ts` uses `join(root, folder)`. Use one `folderPathOf(root, folder)`.
5. A `Remote` is built in two places (`add.ts` `gitSourceOf`, `Fetcher.copyOf`), each with `localRepositories ?? false`. `resolvePackages` already normalizes the flag. `add` could take it from the same place, or `CliEnvironment.localRepositories` could be required, with a default at the composition root.
6. `package-manager.test.ts:113`, "refuses a URL or a ref…", still passes the `-`-prefixed URL through commander. The security test now covers this case properly, so that half can go.

## Root cause
None left of a structural kind. The re-split commits read cleanly: structural first, then the graph amendment, then the feature.
