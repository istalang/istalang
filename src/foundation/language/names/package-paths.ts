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

import { isPathSegment, packageRoot, pathParts, reservedRoots, stdRoot } from './path-segments.ts';

declare const mountBrand: unique symbol;
declare const linkKeyBrand: unique symbol;
declare const copyPathBrand: unique symbol;

/** `/<root>/<name>`: where a manifest mounts a dependency. */
export type Mount = string & { readonly [mountBrand]: true };

/** A manifest's link key or a symlink's target: one mount, or a chain of them joined by `:`. */
export type LinkKey = string & { readonly [linkKeyBrand]: true };

/** One copy of a package, as the root sees it: `/pkg`, `/std`, a mount, or a chain of them. */
export type CopyPath = string & { readonly [copyPathBrand]: true };

/** Why a text is no mount or link key. */
interface NoMount {
  readonly kind: 'malformed' | 'reservedRoot';
}

/** A text read as a link key: the key, or why it is none. */
type LinkKeyReading = { readonly kind: 'key'; readonly key: LinkKey } | NoMount;

/** What joins a copy of a package to the mount of a package nested in it: `/lib/a:/lib/b`. */
const chainSeparator = ':';

/** The root package's own copy. */
export const rootCopy = packageRoot as CopyPath;

/** The standard library's copy, shared by every package. */
export const stdCopy = stdRoot as CopyPath;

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

/** `text` read as a mount, `/<root>/<name>` with a trailing `/` dropped, or why it is none. */
export function mountOf(text: string): Mount | NoMount {
  const [empty, root, name, ...rest] = pathParts(text);
  if (
    empty !== '' ||
    root === undefined ||
    name === undefined ||
    rest.length > 0 ||
    !isPathSegment(root) ||
    !isPathSegment(name)
  ) {
    return { kind: 'malformed' };
  }
  return reservedRoots.has(root) ? { kind: 'reservedRoot' } : (`/${root}/${name}` as Mount);
}

/**
 * `text` split where it chains mounts: the copy path its parts before the last spell, exactly and
 * in their normal form (none for no chain), and its last part; undefined where a part before the
 * last is no mount spelled so.
 */
export function chainOf(
  text: string,
): { readonly outer: CopyPath | undefined; readonly last: string } | undefined {
  const parts = text.split(chainSeparator);
  const last = parts.pop() ?? '';
  if (parts.length === 0) {
    return { outer: undefined, last };
  }
  const key = linkKeyOf(parts.join(chainSeparator));
  return key.kind === 'key' && key.key === parts.join(chainSeparator)
    ? { outer: copyAt(key.key), last }
    : undefined;
}

/** A mount's two segments: its root and the name under it (`lib`, `forms` of `/lib/forms`). */
export function mountParts(mount: Mount): { readonly root: string; readonly name: string } {
  const [, root = '', name = ''] = mount.split('/');
  return { root, name };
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
