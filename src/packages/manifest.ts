/**
 * A package's manifest as the toolchain reads it (proposal 18, `/std/package`): the TypeScript side
 * of the schema `package.ista` is typed by. The codec builds one from the checked constant; the
 * graph and the package manager read it. A package's name and version are values with a canonical
 * form, so they are built here, checked once, and every consumer can rely on them: a name is safe
 * to use as a folder, and a version compares by semver.
 */

import { parse } from 'semver';
import type { LinkKey } from '../foundation/language/names/package-paths.ts';

declare const packageNameBrand: unique symbol;
declare const versionBrand: unique symbol;

/** A package's canonical Git address, `host/owner/repo[/subdir]`. */
export type PackageName = string & { readonly [packageNameBrand]: true };

/** A semantic version, in its one canonical spelling. */
export type Version = string & { readonly [versionBrand]: true };

/** Where a link's package comes from, as a manifest writes it. */
export type Source =
  | { readonly kind: 'git'; readonly url: string; readonly ref: string; readonly dir: string }
  | { readonly kind: 'path'; readonly dir: string }
  | { readonly kind: 'symlink'; readonly path: LinkKey };

/** A source that gives a package of its own, rather than sharing another copy. */
export type FetchedSource = Exclude<Source, { readonly kind: 'symlink' }>;

/** A source that makes its path the same copy as another. */
export type SymlinkSource = Extract<Source, { readonly kind: 'symlink' }>;

/** A program of a package, as its manifest writes it. */
export interface PackageProgram {
  /** Its entry module's path, one of the package's own (`/pkg/main`). */
  readonly main: string;
  /**
   * The JavaScript modules implementing its externs under `ista run`, each by its file's path as an
   * import names one, with its extension (`/lib/orm/host/database.ts`).
   */
  readonly hosts: readonly string[];
}

/** The `const package` of a `package.ista`. */
export interface Manifest {
  readonly name: PackageName;
  readonly version: Version;
  readonly ista: string;
  readonly license: string;
  readonly description: string;
  readonly authors: readonly string[];
  readonly keywords: readonly string[];
  readonly homepage: string | undefined;
  readonly programs: ReadonlyMap<string, PackageProgram>;
  readonly links: ReadonlyMap<LinkKey, Source>;
}

const nameSegment = /^[A-Za-z0-9._-]+$/u;

/** A host, an owner and a repository, at the least. */
const leastNameSegments = 3;

/** `text` as a package name, or undefined when it is no Git address with a dotted host. */
export function packageNameOf(text: string): PackageName | undefined {
  const segments = text.split('/');
  const [host] = segments;
  const wellFormed =
    segments.length >= leastNameSegments &&
    host?.includes('.') === true &&
    segments.every((part) => nameSegment.test(part) && part !== '.' && part !== '..');
  return wellFormed ? (text as PackageName) : undefined;
}

/**
 * Whether `text` names a program (proposal 18, Programs): it is not empty, holds no `/` and doesn't
 * end in `.ista`, which is how `ista run` tells a program's name from a file's path.
 */
export function isProgramName(text: string): boolean {
  return text !== '' && !(text.includes('/') || text.endsWith('.ista'));
}

/** `text` as a version, or undefined when it isn't semver in its canonical spelling. */
export function versionOf(text: string): Version | undefined {
  const parsed = parse(text);
  const build = parsed === null || parsed.build.length === 0 ? '' : `+${parsed.build.join('.')}`;
  return parsed !== null && `${parsed.version}${build}` === text ? (text as Version) : undefined;
}
