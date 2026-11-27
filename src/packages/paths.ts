/**
 * The paths that name packages (proposal 18, Identity): a mount, `/<root>/<name>`, where a manifest
 * puts a dependency; a link key, one mount or a chain of them joined by `:`, as a manifest writes
 * it; and a copy path, the identity of one copy of a package as the root sees it (`/pkg` for the
 * root, `/lib/a` for its mount, `/lib/a:/lib/b` for that package's own mount).
 *
 * Each is built in one place, from text, with its whole invariant checked and a trailing `/`
 * dropped, so equal paths are equal strings. A copy path joins mounts with `:`, a character no
 * segment holds, so a package's own folder `lib/` is never taken for its mount `/lib/…`.
 */

import {
  isPathSegment,
  packageRoot,
  reservedRoots,
  stdRoot,
} from '../foundation/language/names/path-segments.ts';

declare const mountBrand: unique symbol;
declare const linkKeyBrand: unique symbol;
declare const copyPathBrand: unique symbol;

/** `/<root>/<name>`: where a manifest mounts a dependency. */
export type Mount = string & { readonly [mountBrand]: true };

/** A manifest's link key or a symlink's target: one mount, or a chain of them joined by `:`. */
export type LinkKey = string & { readonly [linkKeyBrand]: true };

/** One copy of a package, as the root sees it: `/pkg`, `/std`, a mount, or a chain of them. */
export type CopyPath = string & { readonly [copyPathBrand]: true };

/** A text read as a link key: the key, or why it is none. */
type LinkKeyReading =
  | { readonly kind: 'key'; readonly key: LinkKey }
  | { readonly kind: 'malformed' | 'reservedRoot' };

/** The root package's own copy. */
export const rootCopy = packageRoot as CopyPath;

/** The standard library's copy, shared by every package. */
const stdCopy = stdRoot as CopyPath;

const chainSeparator = ':';

/** `text` as a link key, its mounts normalized, or why it is none. */
export function linkKeyOf(text: string): LinkKeyReading {
  const mounts: Mount[] = [];
  for (const part of text.split(chainSeparator)) {
    const mount = mountOf(part);
    if (typeof mount !== 'string') {
      return mount;
    }
    mounts.push(mount);
  }
  return { kind: 'key', key: mounts.join(chainSeparator) as LinkKey };
}

function mountOf(text: string): Mount | { readonly kind: 'malformed' | 'reservedRoot' } {
  const parts = (text.endsWith('/') ? text.slice(0, -1) : text).split('/');
  const [empty, root, name, ...rest] = parts;
  const wellFormed =
    empty === '' &&
    root !== undefined &&
    name !== undefined &&
    rest.length === 0 &&
    isPathSegment(root) &&
    isPathSegment(name);
  if (!wellFormed) {
    return { kind: 'malformed' };
  }
  return reservedRoots.has(root) ? { kind: 'reservedRoot' } : (`/${root}/${name}` as Mount);
}

/** The mounts a link key or a copy path chains, outermost first; none for `/pkg` and `/std`. */
export function mountsOf(path: LinkKey | CopyPath): readonly Mount[] {
  return path === rootCopy || path === stdCopy ? [] : (path.split(chainSeparator) as Mount[]);
}

/** The copy that `parent`'s link at `mount` gives. */
export function copyIn(parent: CopyPath, mount: Mount): CopyPath {
  return (parent === rootCopy ? mount : `${parent}${chainSeparator}${mount}`) as CopyPath;
}

/** The copy a root manifest's link key names: the root's keys and its copies are spelled alike. */
export function copyAt(key: LinkKey): CopyPath {
  return key as string as CopyPath;
}

/** The root manifest's link key that names `copy`, which is never `/pkg` or `/std`. */
export function keyAt(copy: CopyPath): LinkKey {
  return copy as string as LinkKey;
}

/** Whether `copy` lies inside `ancestor`'s namespace, below it. */
export function isBelow(copy: CopyPath, ancestor: CopyPath): boolean {
  return ancestor === rootCopy
    ? copy !== rootCopy && copy !== stdCopy
    : copy.startsWith(`${ancestor}${chainSeparator}`);
}
