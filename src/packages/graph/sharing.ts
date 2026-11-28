/**
 * The sharing the package manager writes (proposal 18, Resolution): deep copies of one package at
 * caret-compatible versions become one copy, through symlinks among the root's chained keys. The
 * toolchain applies no such policy itself, so this is the package manager's, and its result goes
 * into the root manifest, where it can be read and edited.
 *
 * The symlinks already written are judged on the graph without them, where every deep copy shows
 * its own version: each must still join compatible copies (the same package and caret range),
 * and one whose copies drifted to another major is an error, never silently rewritten. New
 * sharing is chosen on the graph with them, resolved by the one resolver the loader uses.
 *
 * Sharing is chosen one copy at a time, and no choice is undone: a copy is shared only to a stable
 * copy, one that can never be shared away. A copy is stable when neither it nor any copy above it
 * has a rival, a better copy that could stand for it, unless it is the root's own mount or a copy
 * the root overrides, which are never shared. Rivals are counted in the graph the sharing makes,
 * without the copies it drops, so two packages each nested under the other's lower copy still
 * share. Sharing only drops copies, so a copy without a rival keeps none, and every target stays
 * the copy it names. The best copy has the highest version,
 * then is the shallowest (the root's own mount first), then comes first by path; the shallowest
 * copy that a better stable copy stands for is shared first, to the best of them.
 */

import { rcompare, satisfies } from 'semver';
import {
  type CopyPath,
  copyAt,
  copyIn,
  isBelow,
  keyAt,
  type LinkKey,
  mountsOf,
  rootCopy,
} from '../../foundation/language/names/package-paths.ts';
import { compareOrdered } from '../../foundation/language/values/order.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { Manifest, Source, SymlinkSource } from '../manifest.ts';
import { type Copy, type PackageGraph, resolveGraph } from './graph.ts';
import type { GraphError } from './link-errors.ts';

/** A copy that sharing renames: its functions take the name of the copy it now is. */
interface Rename {
  readonly from: CopyPath;
  readonly to: CopyPath;
}

/** The sharing symlinks a root should write, and the renames the new ones make. */
export type Sharing =
  | {
      readonly kind: 'shared';
      readonly links: ReadonlyMap<LinkKey, Source>;
      readonly renamed: readonly Rename[];
    }
  | { readonly kind: 'invalid'; readonly errors: readonly GraphError[] };

/** `root` without its sharing symlinks: the manifest the graph to share is resolved from. */
export function withoutSharing(root: Manifest): Manifest {
  const links = [...root.links].filter(([key, source]) => !isSharing(key, source));
  return { ...root, links: new Map(links) };
}

/** The sharing `current`'s root should write, judged on `unshared`, its graph without sharing. */
export function sharingOf(unshared: PackageGraph, current: Manifest): Sharing {
  const resolution = resolveGraph(current, unshared.copies);
  if (resolution.kind === 'invalid') {
    return resolution;
  }
  if (resolution.kind === 'needs') {
    return unreachable('a symlink fetches nothing, so the shared graph needs no copy more');
  }
  const written = sharingLinksOf(current);
  const errors = written
    .filter(([key]) => !keepsCompatible(unshared, resolution.graph, copyAt(key)))
    .map(
      ([key]): GraphError => ({ kind: 'incompatibleSymlink', site: { writtenIn: rootCopy, key } }),
    );
  if (errors.length > 0) {
    return { kind: 'invalid', errors };
  }
  const overridden = new Set([...current.links.keys()].map(copyAt));
  const renamed = settledRenames(resolution.graph, overridden);
  const links = new Map<LinkKey, Source>([
    ...written,
    ...renamed.map(({ from, to }): [LinkKey, Source] => [
      keyAt(from),
      { kind: 'symlink', path: keyAt(to) },
    ]),
  ]);
  return { kind: 'shared', links, renamed };
}

function isSharing(key: LinkKey, source: Source): boolean {
  return source.kind === 'symlink' && mountsOf(key).length > 1;
}

/** The root's chained keys that symlink a deep copy to another. */
function sharingLinksOf(root: Manifest): readonly [LinkKey, SymlinkSource][] {
  return [...root.links].filter((link): link is [LinkKey, SymlinkSource] => isSharing(...link));
}

/** Whether the copy a sharing symlink replaces is compatible with the copy it now is. */
function keepsCompatible(unshared: PackageGraph, shared: PackageGraph, path: CopyPath): boolean {
  const replaced = unshared.copies.get(path);
  const target = shared.aliases.get(path);
  const now = target === undefined ? undefined : shared.copies.get(target);
  return (
    replaced === undefined ||
    now === undefined ||
    standsFor(now, replaced) ||
    standsFor(replaced, now)
  );
}

/** The new sharing renames over `graph`, one at a time until no copy can be shared. */
function settledRenames(graph: PackageGraph, overridden: ReadonlySet<CopyPath>): readonly Rename[] {
  const renamed: Rename[] = [];
  for (let rename = nextRename(graph, overridden, renamed); rename !== undefined; ) {
    renamed.push(rename);
    rename = nextRename(graph, overridden, renamed);
  }
  return renamed.toSorted((a, b) => compareOrdered(a.from, b.from));
}

/** The shallowest copy left that a stable, better copy can stand for, and the best such copy. */
function nextRename(
  graph: PackageGraph,
  overridden: ReadonlySet<CopyPath>,
  renamed: readonly Rename[],
): Rename | undefined {
  const dropped = (path: CopyPath, by: CopyPath) => path === by || isBelow(path, by);
  const live = [...graph.copies].filter(
    ([path]) => !renamed.some(({ from }) => dropped(path, from)),
  );
  const fixed = (path: CopyPath) => depthOf(path) === 1 || overridden.has(path);
  const shareable = live
    .filter(([path]) => !fixed(path))
    .toSorted(([a], [b]) => depthOf(a) - depthOf(b) || compareOrdered(a, b));
  for (const entry of shareable) {
    // Judged on the graph this rename makes: sharing `entry` drops it and every copy below it.
    const after = live.filter(([path]) => !dropped(path, entry[0]));
    // Only a copy of the same package can stand for another, so rivals are looked for among those.
    const byName = Map.groupBy(after, ([, copy]) => copy.manifest.name);
    const rivalled = (step: CopyPath) => {
      const copy = graph.copies.get(step) ?? unreachable('a live ancestor is a copy');
      const kin = byName.get(copy.manifest.name) ?? [];
      return kin.some((other) => other[0] !== step && better(other, [step, copy]));
    };
    const stable = ([path]: readonly [CopyPath, Copy]) =>
      [...ancestorsOf(path), path].every((step) => fixed(step) || !rivalled(step));
    const [best] = (byName.get(entry[1].manifest.name) ?? [])
      .filter((candidate) => better(candidate, entry) && stable(candidate))
      .toSorted(rank);
    if (best !== undefined) {
      return { from: entry[0], to: best[0] };
    }
  }
  return undefined;
}

/** Whether `candidate` stands for `entry`'s copy and ranks above it. */
function better(candidate: readonly [CopyPath, Copy], entry: readonly [CopyPath, Copy]): boolean {
  return standsFor(candidate[1], entry[1]) && rank(candidate, entry) < 0;
}

/** The copies above `path`, from the root's mount down. */
function ancestorsOf(path: CopyPath): readonly CopyPath[] {
  const ancestors: CopyPath[] = [];
  let current = rootCopy;
  for (const mount of mountsOf(path).slice(0, -1)) {
    current = copyIn(current, mount);
    ancestors.push(current);
  }
  return ancestors;
}

/** Whether `candidate` can stand for `copy`: the same package at a compatible, no lower version. */
function standsFor(candidate: Copy, copy: Copy): boolean {
  return (
    candidate.manifest.name === copy.manifest.name &&
    satisfies(candidate.manifest.version, `^${copy.manifest.version}`)
  );
}

function rank(
  [a, first]: readonly [CopyPath, Copy],
  [b, second]: readonly [CopyPath, Copy],
): number {
  return (
    rcompare(first.manifest.version, second.manifest.version) ||
    depthOf(a) - depthOf(b) ||
    compareOrdered(a, b)
  );
}

function depthOf(path: CopyPath): number {
  return mountsOf(path).length;
}
