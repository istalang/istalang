/**
 * A project's packages as its manifest, lockfile and `vendor/` lay them out (proposal 18): the
 * root's links resolved over the copies the lock pins and `vendor/` holds (vendor/vendored.ts,
 * packages/graph/), read into where each copy's files are and what each copy's mounts give
 * (package-layout.ts).
 *
 * - Builds download nothing, so a copy resolving asks for (`needs`) is one the lock or `vendor/`
 *   lacks, and a lock unlike the one the graph calls for is stale: either is one problem, saying to
 *   run `ista vendor`, and the project then has no packages beyond its root.
 * - What is wrong with a link is reported in the root's manifest: at the link itself where the root
 *   writes it, and at the root's link leading to a dependency whose own manifest writes it.
 * - A root with no manifest, or one that doesn't decode (its own diagnostics say why), has no
 *   packages; an unreadable lockfile reads as an empty one.
 */

import {
  type CopyPath,
  copyIn,
  keyAt,
  type LinkKey,
  type Mount,
  mountsOf,
  rootCopy,
} from '../../foundation/language/names/package-paths.ts';
import { copyOf, type PackageGraph, resolveGraph } from '../../packages/graph/graph.ts';
import { type GraphError, linkProblemOf } from '../../packages/graph/link-errors.ts';
import { staleEntriesOf } from '../../packages/graph/lock-state.ts';
import type { Lock } from '../../packages/lock.ts';
import type { Manifest } from '../../packages/manifest.ts';
import type { Problem } from '../../packages/schema/data-decoding.ts';
import { packageDiagnostics } from '../../packages/schema/diagnostics.ts';
import { diskFiles, type ProjectFiles } from '../project-files.ts';
import { vendoredPathsIn } from '../vendor/package-files.ts';
import { vendoredFolderOf, vendoredKnown } from '../vendor/vendored.ts';
import { declaredLock, declaredManifest, whyUnread } from './manifests.ts';
import { type CopyFolder, noPackages, type PackageLayout } from './package-layout.ts';

/** The packages of the project at `root`, as its files lay them out. */
export function packageLayoutOf(root: string, files: ProjectFiles = diskFiles): PackageLayout {
  const manifest = declaredManifest(root, files);
  if (manifest.kind !== 'read') {
    return noPackages;
  }
  const lockRead = declaredLock(root, files);
  const lock: Lock = lockRead.kind === 'read' ? lockRead.value : new Map();
  const vendored = vendoredKnown(root, lock, files);
  if (vendored.unreadable.size > 0) {
    return {
      ...noPackages,
      problems: [...vendored.unreadable].map(unreadableProblem(manifest.value)),
    };
  }
  const resolution = resolveGraph(manifest.value, vendored.known);
  switch (resolution.kind) {
    case 'invalid':
      return { ...noPackages, problems: resolution.errors.map(rootManifestProblemOf) };
    case 'needs':
      return staleLayout(
        manifest.value,
        resolution.fetch.map(({ copy }) => copy),
      );
    case 'resolved': {
      const { missing, extra, changed } = staleEntriesOf(resolution.graph, lock);
      const stale = [...missing, ...extra, ...changed];
      return stale.length > 0
        ? staleLayout(manifest.value, stale)
        : layoutOf(root, resolution.graph, lock);
    }
    default: {
      const unhandled: never = resolution;
      return unhandled;
    }
  }
}

/** The path of the root manifest's links, and of one of them. */
function linksPath(key?: LinkKey): Problem['path'] {
  const links = { kind: 'field', name: 'links' } as const;
  return key === undefined ? [links] : [links, { kind: 'key', key }];
}

/**
 * A project whose lock or `vendor/` doesn't match its manifests at `copies`: one problem at each
 * root link leading to stale copies, naming them, or at the links where none does (an entry the
 * lock keeps for a link since removed).
 */
function staleLayout(root: Manifest, copies: readonly CopyPath[]): PackageLayout {
  const byLink = new Map<LinkKey | undefined, CopyPath[]>();
  for (const copy of copies) {
    const key = rootLinkTo(root, copy);
    byLink.set(key, [...(byLink.get(key) ?? []), copy]);
  }
  const problems = [...byLink].map(
    ([key, stale]): Problem => ({
      path: linksPath(key),
      diagnostic: (span) => packageDiagnostics.staleLock(span, stale),
    }),
  );
  return { ...noPackages, problems };
}

/**
 * The root's link that leads to `copy`: the chained key overriding it, else the root's link to the
 * outermost mount it lies under; undefined where the root links neither.
 */
function rootLinkTo(root: Manifest, copy: CopyPath): LinkKey | undefined {
  const [outer] = mountsOf(copy);
  const candidates = [
    keyAt(copy),
    ...(outer === undefined ? [] : [keyAt(copyIn(rootCopy, outer))]),
  ];
  return candidates.find((key) => root.links.has(key));
}

/** A dependency whose vendored manifest doesn't read, reported at the root's link leading to it. */
function unreadableProblem(
  root: Manifest,
): (entry: readonly [CopyPath, Parameters<typeof whyUnread>[0]]) => Problem {
  return ([copy, read]) => ({
    path: linksPath(rootLinkTo(root, copy)),
    diagnostic: (span) => packageDiagnostics.dependencyLinkProblem(span, copy, whyUnread(read)),
  });
}

/**
 * `error` as a problem of the root's manifest: at its link where the root writes it, else at the
 * root's link leading to the dependency whose manifest does. The loader and the package manager
 * both report a graph's errors so.
 */
export function rootManifestProblemOf(error: GraphError): Problem {
  const problem = linkProblemOf(error);
  const { writtenIn } = error.site;
  const [through] = mountsOf(writtenIn);
  if (writtenIn === rootCopy || through === undefined) {
    return problem;
  }
  return {
    path: linksPath(keyAt(copyIn(rootCopy, through))),
    diagnostic: (span) =>
      packageDiagnostics.dependencyLinkProblem(span, writtenIn, problem.diagnostic(span).message),
  };
}

/** The layout of `graph`'s copies, each in the folder its entry of `lock` vendors it in. */
function layoutOf(root: string, graph: PackageGraph, lock: Lock): PackageLayout {
  const copies = new Map<CopyPath, CopyFolder>();
  for (const [copy, entry] of lock) {
    if (graph.copies.has(copy)) {
      const folder = vendoredFolderOf(root, entry);
      copies.set(copy, { folder, files: new Set(vendoredPathsIn(folder)) });
    }
  }
  const manifests: [CopyPath, Manifest][] = [
    [rootCopy, graph.root],
    ...[...graph.copies].map(([copy, { manifest }]): [CopyPath, Manifest] => [copy, manifest]),
  ];
  const mounts = new Map(
    manifests.map(([copy, manifest]) => [copy, mountsIn(graph, copy, manifest)] as const),
  );
  const identities = new Map(
    manifests.map(([copy, { name, version }]) => [copy, { name, version }] as const),
  );
  return { copies, mounts, identities, problems: [] };
}

/** The copy each of `manifest`'s own links gives `copy`, by its mount. */
function mountsIn(graph: PackageGraph, copy: CopyPath, manifest: Manifest): Map<Mount, CopyPath> {
  const mounts = new Map<Mount, CopyPath>();
  for (const key of manifest.links.keys()) {
    const [mount, ...chained] = mountsOf(key);
    const target =
      mount === undefined || chained.length > 0 ? undefined : copyOf(graph, copy, mount);
    if (mount !== undefined && target !== undefined) {
      mounts.set(mount, target);
    }
  }
  return mounts;
}
