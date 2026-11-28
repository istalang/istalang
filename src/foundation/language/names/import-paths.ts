/**
 * An import's path (proposal 18, §13.1), as every loader, the formatter and the editor read it: the
 * one home of the toolchain's path syntax, of resolving a path against the module that writes it,
 * and of simplifying how it is written.
 *
 * - A path is absolute, starting with `/` (`/std/json`, `/pkg/billing/tax`), or relative, starting
 *   with `./` or `../`. Anything else, a bare `json` included, is no path: the loaders answer it
 *   with no module, so it is the ordinary missing-module error.
 * - `.` and `..` may stand anywhere and are resolved by position, so a path is read once into its
 *   normal form: `/pkg/../std/json` is `/std/json`, `./a/../b` is `./b`. A trailing `/` is dropped.
 *   A segment holds what `isPathSegment` admits. An empty segment (`a//b`) or a `:` is never one, so no path names a nested mount.
 * - A relative path resolves from the importing module's folder and never climbs out of its
 *   package, so no module id lies outside a package. `/pkg` names the importer's own package.
 * - Simplifying keeps a path's kind: relative stays relative, as short as it can be from the
 *   importer's folder, and absolute stays absolute, in its normal form.
 */

import { isPathSegment, packageRoot, stdRoot } from './path-segments.ts';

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

/** An absolute path, which every resolved path is. */
export type AbsolutePath = Extract<ImportPath, { readonly kind: 'absolute' }>;

const packageRoots: ReadonlySet<string> = new Set(
  [stdRoot, packageRoot].map((root) => root.slice(1)),
);

/** The segments of `path` that name its package: `std` of `/std/time`; undefined under no package. */
function packageOf(path: AbsolutePath): readonly string[] | undefined {
  const [root] = path.segments;
  return root !== undefined && packageRoots.has(root) ? [root] : undefined;
}

/** Whether `path` names a module of a package: it has segments beyond its package's. */
export function isModulePath(path: AbsolutePath): boolean {
  const own = packageOf(path);
  return own !== undefined && path.segments.length > own.length;
}

/** The module path `module`, a module's id, spells; undefined for a module no path names. */
function modulePathOf(module: string): AbsolutePath | undefined {
  const path = importPathOf(module);
  return path?.kind === 'absolute' && isModulePath(path) ? path : undefined;
}

/**
 * The canonical path of the module (or folder) that `path`, written in the module `importer`,
 * names; undefined when it climbs out of the importer's package, or is relative to a module no
 * path names.
 */
export function resolvedImportPath(importer: string, path: ImportPath): AbsolutePath | undefined {
  const from = modulePathOf(importer);
  const own = from === undefined ? undefined : packageOf(from);
  if (path.kind === 'absolute') {
    const [root, ...rest] = path.segments;
    return own !== undefined && `/${root}` === packageRoot
      ? { kind: 'absolute', segments: [...own, ...rest] }
      : path;
  }
  if (from === undefined || own === undefined) {
    return;
  }
  const folder = from.segments.slice(own.length, -1);
  if (path.climbs > folder.length) {
    return;
  }
  const kept = folder.slice(0, folder.length - path.climbs);
  return { kind: 'absolute', segments: [...own, ...kept, ...path.segments] };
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
  const from = importer === undefined ? undefined : modulePathOf(importer);
  const target =
    path.kind === 'absolute' || importer === undefined
      ? undefined
      : resolvedImportPath(importer, path);
  return spelledImportPath(
    from === undefined || target === undefined || !isModulePath(target)
      ? path
      : relativePath(from, target),
  );
}

/**
 * The shortest relative path from the module at `from` to the module at `target` in its package,
 * which a relative path never leaves.
 */
function relativePath(from: AbsolutePath, target: AbsolutePath): ImportPath {
  const own = packageOf(from)?.length ?? 0;
  const folder = from.segments.slice(own, -1);
  const to = target.segments.slice(own);
  let shared = 0;
  while (shared < folder.length && shared < to.length - 1 && folder[shared] === to[shared]) {
    shared += 1;
  }
  return { kind: 'relative', climbs: folder.length - shared, segments: to.slice(shared) };
}
