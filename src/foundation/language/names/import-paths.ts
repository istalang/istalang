/**
 * An import's path (proposal 18, §13.1), as every loader, the formatter and the editor read it: the
 * one home of the toolchain's path syntax, of where a module lies (its package copy and its path
 * in it), of resolving a path against the module that writes it, and of simplifying how it is
 * written.
 *
 * - A path is absolute, starting with `/` (`/std/json`, `/pkg/billing/tax`, `/lib/forms/form`), or
 *   relative, starting with `./` or `../`. Anything else, a bare `json` included, is no path: the
 *   loaders answer it with no module, so it is the ordinary missing-module error.
 * - `.` and `..` may stand anywhere and are resolved by position, so a path is read once into its
 *   normal form: `/pkg/../std/json` is `/std/json`, `./a/../b` is `./b`. A trailing `/` is dropped.
 *   A segment holds what `isPathSegment` admits. An empty segment (`a//b`) or a `:` is never one,
 *   so no import names a nested mount.
 * - A module's canonical path (its id) is its place: the copy of the package it belongs to (`/std`,
 *   `/pkg`, a mount `/lib/a`, or a chain of them joined by `:`, `/lib/a:/lib/b`) and its path in
 *   that copy. Mounts have two segments, so the place is read off the text alone.
 * - Written in a module, `/pkg` names its own package, `/std` the standard library, and any other
 *   root one of its package's mounts, which only its package's manifest can say the copy of; a
 *   relative path resolves from the module's folder and never climbs out of its package.
 * - Simplifying keeps a path's kind: relative stays relative, as short as it can be from the
 *   importer's folder, and absolute stays absolute, in its normal form.
 */

import {
  type CopyPath,
  chainOf,
  copyIn,
  type Mount,
  mountOf,
  rootCopy,
  stdCopy,
} from './package-paths.ts';
import { isPathSegment } from './path-segments.ts';

/** A path in its normal form, every `.` and `..` resolved. */
export type ImportPath =
  | { readonly kind: 'absolute'; readonly segments: readonly string[] }
  | RelativePath;

interface RelativePath {
  readonly kind: 'relative';
  /** How many folders it climbs from the importer's before its segments. */
  readonly climbs: number;
  readonly segments: readonly string[];
}

const relativeStart = /^\.\.?(?:\/|$)/u;

/**
 * `text` read as an import's path, or as a folder of one (`./`, `/std`), in its normal form;
 * undefined when it is neither.
 */
export function importPathOf(text: string): ImportPath | undefined {
  const absolute = text.startsWith('/');
  if (!(absolute || relativeStart.test(text))) {
    return;
  }
  const body = absolute ? text.slice(1) : text;
  const parts = body === '' ? [] : body.split('/');
  // One trailing `/` ends a folder; any other empty part is an empty segment, which no path holds.
  if (parts.length > 1 && parts.at(-1) === '') {
    parts.pop();
  }
  const normal = normalized(parts);
  if (normal === undefined || (absolute && normal.climbs > 0)) {
    return;
  }
  return absolute
    ? { kind: 'absolute', segments: normal.segments }
    : { kind: 'relative', ...normal };
}

/**
 * `parts` with each `.` dropped and each `..` taking back the segment before it, or counted as a
 * climb where there is none; undefined at a part no segment is.
 */
function normalized(parts: readonly string[]): Omit<RelativePath, 'kind'> | undefined {
  const segments: string[] = [];
  let climbs = 0;
  for (const part of parts) {
    if (part === '..') {
      climbs += segments.pop() === undefined ? 1 : 0;
    } else if (part !== '.') {
      if (!isPathSegment(part)) {
        return;
      }
      segments.push(part);
    }
  }
  return { climbs, segments };
}

/** How `path` is written in its normal form. */
export function spelledImportPath(path: ImportPath): string {
  if (path.kind === 'absolute') {
    return `/${path.segments.join('/')}`;
  }
  const lead = path.climbs === 0 ? './' : '../'.repeat(path.climbs);
  return `${lead}${path.segments.join('/')}`;
}

/**
 * Where a module (or a folder) lies: the copy of the package holding it, `/std`, `/pkg`, a mount or
 * a chain of them, and its path in that copy, empty for the copy's own folder.
 */
export interface ModulePlace {
  readonly copy: CopyPath;
  readonly path: readonly string[];
}

/** The canonical path of a module (or folder) at `place`. */
export function spelledModulePlace({ copy, path }: ModulePlace): string {
  return path.length === 0 ? copy : `${copy}/${path.join('/')}`;
}

/**
 * The place `text` spells as a canonical path: in the standard library, the root package or a
 * mount's copy, its path in the normal form; undefined for any other text, a module no path names
 * (an editor's unsaved buffer) included.
 */
export function modulePlaceOf(text: string): ModulePlace | undefined {
  const chain = chainOf(text);
  const path = chain === undefined ? undefined : importPathOf(chain.last);
  if (chain === undefined || path?.kind !== 'absolute' || spelledImportPath(path) !== chain.last) {
    return;
  }
  const [root, name, ...rest] = path.segments;
  const fixed = root === undefined ? undefined : fixedRootOf(root);
  if (fixed !== undefined) {
    return chain.outer === undefined ? { copy: fixed, path: path.segments.slice(1) } : undefined;
  }
  const mount = mountNamed(root, name);
  if (mount === undefined) {
    return;
  }
  return { copy: copyIn(chain.outer ?? rootCopy, mount), path: rest };
}

/** The fixed root `root` names, as a copy: `/std` or `/pkg`; undefined for a mount's root. */
function fixedRootOf(root: string): CopyPath | undefined {
  const spelled = `/${root}`;
  return [stdCopy, rootCopy].find((copy) => copy === spelled);
}

/** The mount `/<root>/<name>`; undefined where the two segments make none. */
function mountNamed(root: string | undefined, name: string | undefined): Mount | undefined {
  const mount = root === undefined || name === undefined ? undefined : mountOf(`/${root}/${name}`);
  return typeof mount === 'string' ? mount : undefined;
}

/**
 * What a path written in a module names: a place in the importer's own package or the standard
 * library, or a place under one of the importer's package's mounts, whose copy that package's
 * manifest decides.
 */
export type ResolvedImport =
  | ({ readonly kind: 'place' } & ModulePlace)
  | {
      readonly kind: 'mount';
      /** The copy whose mount it goes through: the importer's. */
      readonly from: CopyPath;
      readonly mount: Mount;
      readonly path: readonly string[];
    };

/**
 * What `path`, written in the module `importer` (its canonical path), names; undefined when it
 * climbs out of the importer's package, is under a root held for the toolchain, or is relative to
 * a module no path names. A module no path names (an unsaved buffer) imports as the root package.
 */
export function resolvedImportPath(importer: string, path: ImportPath): ResolvedImport | undefined {
  const from = modulePlaceOf(importer);
  if (path.kind === 'relative') {
    if (from === undefined) {
      return;
    }
    const folder = from.path.slice(0, -1);
    if (path.climbs > folder.length) {
      return;
    }
    const kept = folder.slice(0, folder.length - path.climbs);
    return { kind: 'place', copy: from.copy, path: [...kept, ...path.segments] };
  }
  const [root, name, ...rest] = path.segments;
  if (root === undefined) {
    return;
  }
  const fixed = fixedRootOf(root);
  if (fixed !== undefined) {
    const copy = fixed === rootCopy ? (from?.copy ?? rootCopy) : fixed;
    return { kind: 'place', copy, path: path.segments.slice(1) };
  }
  const mount = mountNamed(root, name);
  return mount === undefined
    ? undefined
    : { kind: 'mount', from: from?.copy ?? rootCopy, mount, path: rest };
}

/**
 * `text` written more simply, in the module `importer` when it is known: its normal form, and a
 * relative path to a module as short as it can be from the importer's folder. A text that is no
 * path is returned as written, and a relative one that names a folder, or leaves its package, in
 * its normal form.
 */
export function simplifiedImportOf(importer: string | undefined, text: string): string {
  const path = importPathOf(text);
  if (path === undefined) {
    return text;
  }
  const from = importer === undefined ? undefined : modulePlaceOf(importer);
  const target =
    path.kind === 'absolute' || importer === undefined
      ? undefined
      : resolvedImportPath(importer, path);
  return spelledImportPath(
    from === undefined || target?.kind !== 'place' || target.path.length === 0
      ? path
      : relativePath(from.path, target.path),
  );
}

/**
 * The shortest relative path from the module at `from` to the module at `target`, both paths in
 * one package, which a relative path never leaves.
 */
function relativePath(from: readonly string[], target: readonly string[]): ImportPath {
  const folder = from.slice(0, -1);
  let shared = 0;
  while (
    shared < folder.length &&
    shared < target.length - 1 &&
    folder[shared] === target[shared]
  ) {
    shared += 1;
  }
  return { kind: 'relative', climbs: folder.length - shared, segments: target.slice(shared) };
}

/**
 * The mounts of each copy of a package a program holds: by the copy (`/pkg`, `/lib/a`), each mount
 * its package links (`/lib/forms`) with the copy that link gives, symlinks followed. Only the
 * packages' manifests can say them; a program with no packages has none.
 */
export type PackageMounts = ReadonlyMap<CopyPath, ReadonlyMap<Mount, CopyPath>>;

/** The mounts of a program with no packages. */
export const noMounts: PackageMounts = new Map();

/**
 * The place a resolved import names, through the mounts `mounts` give where it goes through one;
 * undefined where the importer's package links nothing at that mount.
 */
export function placeOfImport(
  target: ResolvedImport,
  mounts: PackageMounts,
): ModulePlace | undefined {
  if (target.kind === 'place') {
    return target;
  }
  const copy = mounts.get(target.from)?.get(target.mount);
  return copy === undefined ? undefined : { copy, path: target.path };
}
