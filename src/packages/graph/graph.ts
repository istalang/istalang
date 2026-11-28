/**
 * The package graph (proposal 18, Resolution): every copy of a package the root reaches through
 * links, applied literally. The root's chained keys override a dependency's link, symlinks make a
 * path the same copy as another, and nothing selects versions.
 *
 * Resolution is pure, and its manifests arrive as `known` copies: the loader gives them from the
 * lock and `vendor/`, the package manager from what it fetched. A copy not known yet, or known by a
 * pin that no longer answers the source its link now writes, stops the walk there and is asked for
 * (`needs`), so the package manager learns the deep packages to fetch from
 * the very resolver the loader uses, round after round. Errors that more manifests can't undo end
 * the walk first. Those that depend on the whole graph (stale overrides, symlinks) are judged once
 * nothing is missing.
 *
 * A dependency's `Path` link names a folder of that dependency's own repository, so the walk reads
 * it against the dependency's pin before anything else: a Git pin gives the same repository at its
 * commit, the folder joined, and a folder of the root gives that folder joined. Copies, fetches and
 * the lock therefore only ever see sources a driver can fetch, and a folder climbing out of its
 * repository is an error at its link.
 *
 * Every output is sorted by copy path, so it depends on the manifests alone, never on the order
 * their links were written or fetched in.
 */

import {
  type CopyPath,
  copyAt,
  copyIn,
  type LinkKey,
  type Mount,
  mountsOf,
  rootCopy,
} from '../../foundation/language/names/package-paths.ts';
import { compareOrdered } from '../../foundation/language/values/order.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { joinedFolder, repositoryFolderOf } from '../folders.ts';
import { fetchedIdentityOf, type Pinned, pins } from '../lock.ts';
import type { FetchedSource, Manifest, Source } from '../manifest.ts';
import type { GraphError, LinkSite } from './link-errors.ts';
import { resolveSymlinks, type Symlink } from './symlinks.ts';

/** A copy's manifest and pin, as its driver knows them. */
export interface KnownCopy {
  readonly manifest: Manifest;
  readonly pinned: Pinned;
}

/** The copies a driver can give, by copy path. */
export type Known = ReadonlyMap<CopyPath, KnownCopy>;

/** A copy of a package in the graph, and the link that gives it. */
export interface Copy extends KnownCopy {
  readonly source: FetchedSource;
  readonly site: LinkSite;
}

/** A copy the walk reached but `known` lacks, with the source to fetch it from. */
interface Fetch {
  readonly copy: CopyPath;
  readonly source: FetchedSource;
  readonly site: LinkSite;
}

/** The resolved graph: its copies, and each symlinked path with the copy it is. */
export interface PackageGraph {
  readonly root: Manifest;
  readonly copies: ReadonlyMap<CopyPath, Copy>;
  readonly aliases: ReadonlyMap<CopyPath, CopyPath>;
}

/** What one round of resolution gives. */
export type Resolution =
  | { readonly kind: 'resolved'; readonly graph: PackageGraph }
  | { readonly kind: 'needs'; readonly fetch: readonly Fetch[] }
  | { readonly kind: 'invalid'; readonly errors: readonly GraphError[] };

interface Override {
  readonly source: Source;
  readonly site: LinkSite;
}

interface Visit {
  readonly copy: CopyPath;
  readonly manifest: Manifest;
  /** What this copy was fetched as; the root has no pin. */
  readonly pinned: Pinned | undefined;
  /** The copies from the root down to this one, with what each fetched. */
  readonly trail: readonly { readonly copy: CopyPath; readonly identity: string }[];
}

/** The graph `root`'s links give over `known`, the copies still to fetch, or what is wrong. */
export function resolveGraph(root: Manifest, known: Known): Resolution {
  const overrides = overridesOf(root);
  const walk = new Walk(known, overrides).run(root);
  if (walk.errors.length > 0) {
    return invalid(walk.errors);
  }
  if (walk.fetch.length > 0) {
    return { kind: 'needs', fetch: walk.fetch.toSorted((a, b) => compareOrdered(a.copy, b.copy)) };
  }
  const stale = [...overrides]
    .filter(([copy]) => !walk.used.has(copy))
    .map(([, { site }]): GraphError => ({ kind: 'staleOverride', site }));
  const symlinked = resolveSymlinks(walk.copies, walk.symlinks);
  const problems = [...stale, ...symlinked.errors];
  if (problems.length > 0) {
    return invalid(problems);
  }
  const graph: PackageGraph = {
    root,
    copies: sortedByPath(walk.copies),
    aliases: sortedByPath(symlinked.aliases),
  };
  return { kind: 'resolved', graph };
}

/** What one walk from the root reached, and what it lacked. */
interface Walked {
  readonly copies: ReadonlyMap<CopyPath, Copy>;
  readonly symlinks: ReadonlyMap<CopyPath, Symlink>;
  readonly fetch: readonly Fetch[];
  readonly errors: readonly GraphError[];
  /** The copies whose link a root override replaced. */
  readonly used: ReadonlySet<CopyPath>;
}

/** One walk from the root down every link, collecting what it reaches and what it lacks. */
class Walk {
  readonly #copies = new Map<CopyPath, Copy>();
  readonly #symlinks = new Map<CopyPath, Symlink>();
  readonly #fetch: Fetch[] = [];
  readonly #errors: GraphError[] = [];
  readonly #used = new Set<CopyPath>();
  readonly #pending: Visit[] = [];
  readonly #known: Known;
  readonly #overrides: ReadonlyMap<CopyPath, Override>;

  constructor(known: Known, overrides: ReadonlyMap<CopyPath, Override>) {
    this.#known = known;
    this.#overrides = overrides;
  }

  run(root: Manifest): Walked {
    this.#pending.push({ copy: rootCopy, manifest: root, pinned: undefined, trail: [] });
    for (let visit = this.#pending.pop(); visit !== undefined; visit = this.#pending.pop()) {
      for (const [key, written] of visit.manifest.links) {
        this.#follow(visit, key, written);
      }
    }
    return {
      copies: this.#copies,
      symlinks: this.#symlinks,
      fetch: this.#fetch,
      errors: this.#errors,
      used: this.#used,
    };
  }

  #follow(visit: Visit, key: LinkKey, written: Source): void {
    const [mount, ...chained] = mountsOf(key);
    if (chained.length > 0) {
      if (visit.copy !== rootCopy) {
        this.#errors.push({ kind: 'chainedKeyInDependency', site: { writtenIn: visit.copy, key } });
      }
      return;
    }
    const copy = copyIn(visit.copy, mount ?? unreachable('a link key names a mount'));
    const own = { source: written, site: { writtenIn: visit.copy, key } };
    const link = this.#linkAt(copy, own);
    const { site } = link;
    if (link.source.kind === 'symlink') {
      this.#symlinks.set(copy, { target: link.source.path, site });
      return;
    }
    const source = link === own ? withinParent(visit.pinned, link.source) : link.source;
    if (source === undefined) {
      this.#errors.push({ kind: 'pathOutsideRepository', site });
      return;
    }
    const entry = this.#known.get(copy);
    if (entry === undefined || !pins(entry.pinned, source)) {
      this.#fetch.push({ copy, source, site });
      return;
    }
    this.#enter(visit, copy, { ...entry, source, site });
  }

  /** The link that gives `copy`: the root's override of it, or the one its parent writes. */
  #linkAt(copy: CopyPath, written: Override): Override {
    const override = this.#overrides.get(copy);
    if (override === undefined) {
      return written;
    }
    this.#used.add(copy);
    return override;
  }

  #enter(visit: Visit, copy: CopyPath, reached: Copy): void {
    const identity = fetchedIdentityOf(reached.pinned);
    const repeat = visit.trail.findIndex((step) => step.identity === identity);
    if (repeat >= 0) {
      const chain = [...visit.trail.slice(repeat).map((step) => step.copy), copy];
      this.#errors.push({ kind: 'sourceCycle', site: reached.site, chain });
      return;
    }
    this.#copies.set(copy, reached);
    const trail = [...visit.trail, { copy, identity }];
    this.#pending.push({ copy, manifest: reached.manifest, pinned: reached.pinned, trail });
  }
}

/**
 * The source a link `parent` writes stands for: a `Path` link read against its parent's pin, as
 * its repository at the pinned commit or as the root's folder, the folder joined; undefined when
 * the folder climbs out of the repository. The root's own links stand as written.
 */
function withinParent(
  parent: Pinned | undefined,
  source: FetchedSource,
): FetchedSource | undefined {
  if (parent === undefined || source.kind !== 'path') {
    return source;
  }
  if (parent.kind === 'path') {
    const dir = joinedFolder(parent.dir, source.dir);
    return dir === undefined ? undefined : { kind: 'path', dir };
  }
  const dir = joinedFolder(parent.dir, source.dir);
  const inside = dir === undefined ? undefined : repositoryFolderOf(dir);
  return inside === undefined
    ? undefined
    : { kind: 'git', url: parent.url, ref: parent.commit, dir: inside };
}

/** The copy `importer`'s link at `mount` names, symlinks followed; undefined if it has none. */
export function copyOf(
  graph: PackageGraph,
  importer: CopyPath,
  mount: Mount,
): CopyPath | undefined {
  const copy = copyIn(importer, mount);
  return graph.copies.has(copy) ? copy : graph.aliases.get(copy);
}

/** The root's chained keys, by the copy whose link each replaces. */
function overridesOf(root: Manifest): ReadonlyMap<CopyPath, Override> {
  const overrides = new Map<CopyPath, Override>();
  for (const [key, source] of root.links) {
    if (mountsOf(key).length > 1) {
      overrides.set(copyAt(key), { source, site: { writtenIn: rootCopy, key } });
    }
  }
  return overrides;
}

function invalid(errors: readonly GraphError[]): Resolution {
  const keyOf = (error: GraphError) => `${error.site.writtenIn} ${error.site.key} ${error.kind}`;
  return { kind: 'invalid', errors: errors.toSorted((a, b) => compareOrdered(keyOf(a), keyOf(b))) };
}

function sortedByPath<Value>(map: ReadonlyMap<CopyPath, Value>): ReadonlyMap<CopyPath, Value> {
  return new Map([...map].toSorted(([a], [b]) => compareOrdered(a, b)));
}
