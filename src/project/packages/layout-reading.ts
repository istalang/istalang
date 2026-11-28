/**
 * A project's packages as its manifest, lockfile and `../vendor/` lay them out (proposal 18): the
 * root's links resolved over the copies the lock pins and `../vendor/` holds (vendor/vendored.ts,
 * packages/graph/), read into where each copy's files are and what each copy's mounts give
 * (package-layout.ts).
 *
 * - Builds download nothing, so a copy resolving asks for (`needs`) is one the lock or `../vendor/`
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
import { declaredLock, declaredManifest } from './manifests.ts';
import { type CopyFolder, noPackages, type PackageLayout } from './package-layout.ts';

/** The packages of the project at `root`, as its files lay them out. */
export function packageLayoutOf(root: string, files: ProjectFiles = diskFiles): PackageLayout {
  const manifest = declaredManifest(root, files);
  if (manifest === undefined) {
    return noPackages;
  }
  const lock: Lock = declaredLock(root, files) ?? new Map();
  const resolution = resolveGraph(manifest, vendoredKnown(root, lock, files));
  switch (resolution.kind) {
    case 'invalid':
      return { ...noPackages, problems: resolution.errors.map(problemOf) };
    case 'needs':
      return staleLayout(resolution.fetch.map(({ copy }) => copy));
    case 'resolved': {
      const { missing, extra, changed } = staleEntriesOf(resolution.graph, lock);
      const stale = [...missing, ...extra, ...changed];
      return stale.length > 0 ? staleLayout(stale) : layoutOf(root, resolution.graph, lock);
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

/** A project whose lock or `../vendor/` doesn't match its manifests at `copies`. */
function staleLayout(copies: readonly CopyPath[]): PackageLayout {
  const problem: Problem = {
    path: linksPath(),
    diagnostic: (span) => packageDiagnostics.staleLock(span, copies),
  };
  return { ...noPackages, problems: [problem] };
}

/**
 * `error` as a problem of the root's manifest: at its link where the root writes it, else at the
 * root's link leading to the dependency whose manifest does.
 */
function problemOf(error: GraphError): Problem {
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
  const linked: CopyPath[] = [];
  for (const [copy, entry] of lock) {
    const folder = graph.copies.has(copy) ? vendoredFolderOf(root, entry) : undefined;
    const walked = folder === undefined ? undefined : vendoredPathsIn(folder);
    if (folder !== undefined && walked?.kind === 'vendored') {
      copies.set(copy, { folder, files: new Set(walked.value) });
    } else if (walked?.kind === 'linked') {
      linked.push(copy);
    }
  }
  if (linked.length > 0) {
    return staleLayout(linked);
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
