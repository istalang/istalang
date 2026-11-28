/**
 * Resolving a root's packages by fetching what the graph asks for (proposal 18, Resolution and
 * Vendoring): the package manager's driver of the one resolver (packages/graph/graph.ts). It
 * starts from what is vendored already and answers each round of `needs`, a Git copy fetched and
 * vendored, a folder of the root read where it lies, until the graph resolves.
 *
 * Nothing is written here: what was fetched is pending until the command that asked succeeds, so a
 * refusal leaves `vendor/` as it was. A vendored copy counts as known only when its folder still hashes to its lock entry, so a folder
 * edited by hand or planted under a lucky name is fetched again rather than trusted. A copy the lock
 * pins keeps its pinned commit while its link still writes the same source, so only `ista update`
 * moves a branch, and a pinned commit fetched again must give the content the lock recorded. A
 * refreshed copy, or one whose source changed, resolves its ref afresh. One run fetches each
 * repository commit once, however many copies reach it.
 */

import { join } from 'node:path';
import type { CopyPath } from '../../../../foundation/language/names/package-paths.ts';
import type { KnownCopy, PackageGraph } from '../../../../packages/graph/graph.ts';
import { resolveGraph } from '../../../../packages/graph/graph.ts';
import type { GraphError } from '../../../../packages/graph/link-errors.ts';
import { type PackageFile, packageFolderOf } from '../../../../packages/hash.ts';
import { type Lock, type PinnedGit, pins } from '../../../../packages/lock.ts';
import type { FetchedSource, Manifest } from '../../../../packages/manifest.ts';
import { manifestFileName } from '../../../../project/package-root.ts';
import { rootManifestProblemOf } from '../../../../project/packages/layout-reading.ts';
import { readManifest } from '../../../../project/packages/manifests.ts';
import type { ProjectFiles } from '../../../../project/project-files.ts';
import { diskFiles } from '../../../../project/project-files.ts';
import { isIntact, vendoredHash, vendoredKnown } from '../../../../project/vendor/vendored.ts';
import { commitOf, fetchCommit, type Remote } from './git.ts';
import { PackageError } from './package-error.ts';
import { stagedPackage } from './staged-package.ts';

/** A package fetched for a folder of `vendor/` that doesn't hold it yet. */
export interface PendingPackage {
  readonly folder: string;
  readonly files: readonly PackageFile[];
}

/** The graph resolved, and the packages to vendor once the whole command succeeds. */
export interface Resolved {
  readonly graph: PackageGraph;
  readonly pending: readonly PendingPackage[];
}

/** What to resolve: the root's manifest, its lock as written, and the copies to resolve afresh. */
export interface ResolveRequest {
  readonly root: string;
  /** Where the root's texts come from: the disk, with a manifest edited in memory over it. */
  readonly files: ProjectFiles;
  readonly manifest: Manifest;
  readonly lock: Lock;
  readonly refreshed: (copy: CopyPath) => boolean;
  /** Whether a dependency's manifest may name a local repository (tests). */
  readonly localRepositories: boolean;
}

/** `request`'s graph, every copy it reaches fetched and vendored; a PackageError when it can't be. */
export function resolvePackages(request: ResolveRequest): Resolved {
  const known = new Map<CopyPath, KnownCopy>(
    vendoredKnown(
      request.root,
      request.lock,
      diskFiles,
      (copy, locked) => !request.refreshed(copy) && isIntact(request.root, locked),
    ).known,
  );
  const fetcher = new Fetcher(request);
  for (;;) {
    const resolution = resolveGraph(request.manifest, known);
    if (resolution.kind === 'resolved') {
      return { graph: resolution.graph, pending: fetcher.pending };
    }
    if (resolution.kind === 'invalid') {
      throw linksRefusal(request, resolution.errors);
    }
    for (const { copy, source } of resolution.fetch) {
      try {
        known.set(copy, fetcher.copyOf(copy, source));
      } catch (error) {
        throw error instanceof PackageError
          ? new PackageError(`${copy}: ${error.message}`, { cause: error, program: error.program })
          : error;
      }
    }
  }
}

/** Fetches copies for one run, each repository commit once. */
class Fetcher {
  readonly pending: PendingPackage[] = [];
  readonly #request: ResolveRequest;
  readonly #fetched = new Map<string, KnownCopy & { readonly pinned: PinnedGit }>();

  /** The repositories the root's manifest names, which it trusts as it trusts itself. */
  readonly #namedByRoot: ReadonlySet<string>;

  constructor(request: ResolveRequest) {
    this.#request = request;
    this.#namedByRoot = new Set(
      [...request.manifest.links.values()].flatMap((link) =>
        link.kind === 'git' ? [link.url] : [],
      ),
    );
  }

  /** The copy at `copy` from `source`: its manifest and pin. */
  copyOf(copy: CopyPath, source: FetchedSource): KnownCopy {
    if (source.kind === 'path') {
      const read = readManifest(join(this.#request.root, source.dir));
      if (read.kind !== 'read') {
        throw new PackageError(`the folder ${source.dir} holds no valid package.ista.`, {
          program: read.kind === 'invalid' ? read.program : undefined,
        });
      }
      return { manifest: read.value, pinned: { kind: 'path', dir: source.dir } };
    }
    const remote: Remote = {
      url: source.url,
      namedByRoot: this.#namedByRoot.has(source.url),
      localRepositories: this.#request.localRepositories,
    };
    const locked = this.#request.lock.get(copy)?.source;
    const pinned =
      !this.#request.refreshed(copy) && locked?.kind === 'git' && pins(locked, source)
        ? locked
        : undefined;
    const commit = pinned?.commit ?? commitOf(remote, source.ref);
    const key = JSON.stringify([source.url, source.dir, commit]);
    const known = this.#fetched.get(key) ?? this.#fetch(remote, source, commit, pinned);
    this.#fetched.set(key, known);
    return { ...known, pinned: { ...known.pinned, ref: source.ref } };
  }

  #fetch(
    remote: Remote,
    source: Extract<FetchedSource, { kind: 'git' }>,
    commit: string,
    pinned: PinnedGit | undefined,
  ): KnownCopy & { readonly pinned: PinnedGit } {
    const fetched = fetchCommit(remote, commit);
    try {
      const staged = stagedPackage(fetched, source.dir);
      try {
        if (pinned !== undefined && staged.hash !== pinned.hash) {
          throw new PackageError(
            `${commit} no longer gives the content the lock recorded; \`ista update\` takes what it gives now.`,
          );
        }
        const read = readManifest(staged.folder);
        if (read.kind !== 'read') {
          throw new PackageError(`it has no valid package.ista at ${commit}.`, {
            program: read.kind === 'invalid' ? read.program : undefined,
          });
        }
        const pin: PinnedGit = { ...source, commit: staged.commit, hash: staged.hash };
        const folder = packageFolderOf({
          name: read.value.name,
          version: read.value.version,
          source: pin,
        });
        if (vendoredHash(this.#request.root, folder) !== staged.hash) {
          this.pending.push({ folder, files: staged.files });
        }
        return { manifest: read.value, pinned: pin };
      } finally {
        staged.dispose();
      }
    } finally {
      fetched.dispose();
    }
  }
}

/**
 * The refusal of a root whose links resolve to `errors`: its manifest read again with each error
 * placed as the loader places it (at the root's link, or the root's link leading to the dependency
 * that writes it), so the CLI shows each at its file and line.
 */
export function linksRefusal(
  { root, files }: Pick<ResolveRequest, 'root' | 'files'>,
  errors: readonly GraphError[],
): PackageError {
  const read = readManifest(root, files, errors.map(rootManifestProblemOf));
  return new PackageError(`${manifestFileName}'s links don't resolve.`, {
    program: read.kind === 'none' ? undefined : read.program,
  });
}
