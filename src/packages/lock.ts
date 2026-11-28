/**
 * The lockfile's model (proposal 18, `package-lock.ista`): one entry per copy, its source pinned. A
 * Git source pins a commit and the content hash vendoring checks; only the root's own `Path`
 * packages, already in its repository, pin no more than their folder. Whether a pin still answers
 * the source a manifest now writes has one home here, since the stale-lock check and the package
 * manager's reuse of pins both ask it, and whether two sources are one, which sharing asks too.
 */

import type { CopyPath } from '../foundation/language/names/package-paths.ts';
import type { FetchedSource, PackageName, Source, Version } from './manifest.ts';

/** A Git source pinned to a commit and its vendored content's hash. */
export interface PinnedGit {
  readonly kind: 'git';
  readonly url: string;
  readonly ref: string;
  readonly dir: string;
  readonly commit: string;
  readonly hash: string;
}

/** A source as resolved: a Git source pinned, or a folder of the root's repository. */
export type Pinned = PinnedGit | { readonly kind: 'path'; readonly dir: string };

/** One copy's lock entry. */
export interface Locked {
  readonly name: PackageName;
  readonly version: Version;
  readonly source: Pinned;
}

/** The lockfile: an entry per copy, in the order of their copy paths. */
export type Lock = ReadonlyMap<CopyPath, Locked>;

const fullCommit = /^[0-9a-f]{40}$/u;

/** Whether `text` is a full commit name, as a pin names one: 40 hex digits. */
export function isFullCommit(text: string): boolean {
  return fullCommit.test(text);
}

/** Whether `pinned` still answers `source`: the source it was pinned from is that source. */
export function pins(pinned: Pinned, source: FetchedSource): boolean {
  return sameSource(sourceOfPin(pinned), source);
}

/** The source `pinned` was pinned from. */
function sourceOfPin(pinned: Pinned): FetchedSource {
  return pinned.kind === 'git'
    ? { kind: 'git', url: pinned.url, ref: pinned.ref, dir: pinned.dir }
    : { kind: 'path', dir: pinned.dir };
}

/** Whether two sources name the same place, field by field: the one home of a source's identity. */
export function sameSource(first: Source, second: Source): boolean {
  switch (first.kind) {
    case 'git':
      return (
        second.kind === 'git' &&
        first.url === second.url &&
        first.ref === second.ref &&
        first.dir === second.dir
      );
    case 'path':
      return second.kind === 'path' && first.dir === second.dir;
    case 'symlink':
      return second.kind === 'symlink' && first.path === second.path;
    default: {
      const unhandled: never = first;
      return unhandled;
    }
  }
}

/** Whether two lock entries say the same. */
export function sameLocked(first: Locked, second: Locked): boolean {
  return (
    first.name === second.name &&
    first.version === second.version &&
    samePin(first.source, second.source)
  );
}

function samePin(first: Pinned, second: Pinned): boolean {
  return (
    pins(first, second) &&
    (first.kind !== 'git' ||
      (second.kind === 'git' && first.commit === second.commit && first.hash === second.hash))
  );
}

/**
 * The identity of what `pinned` fetched, which a chain of links must not reach twice. A `path` pin
 * is the root's own folder, relative to the root, so its folder alone identifies it.
 */
export function fetchedIdentityOf(pinned: Pinned): string {
  return pinned.kind === 'git'
    ? JSON.stringify(['git', pinned.url, pinned.dir, pinned.commit])
    : JSON.stringify(['path', pinned.dir]);
}
