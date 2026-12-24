/**
 * A linked package's externs, bound by that package's own host module (`istalang/externs`): the
 * module keys them as its package sees them, `/pkg/sessions.open(/lib/pool/pool.Pool)`, whatever
 * mount a root links the package at, and a program holds them as its root does,
 * `/lib/orm/sessions.open(/lib/orm:/lib/pool/pool.Pool)`. One module so serves every root, and
 * no host writes a key again.
 *
 * - **Its links say where each name leads,** since a symlink makes a path another copy, which no
 *   prefix gives: `/lib/pool` of the package at `/lib/orm` may be the root's own `/lib/pool`. They
 *   come from the program: `ista run` has it compiled, and a host reads them in the interface built
 *   beside its module (`packages`, definition/formats/interface.ts).
 * - A module's key is spelled as the root sees it, never the program's keys as the package does:
 *   two of a package's mounts may be one copy at the root, whose name then has several spellings
 *   there.
 * - A key that names a package its own doesn't link, or that is no key, implements nothing, so it is
 *   refused rather than left to show as an extern missing.
 */

import { respelledKey } from '../../../definition/keys/key-reading.ts';
import { modulePlaceOf } from '../../../foundation/language/names/import-paths.ts';
import { mountsOf, rootCopy, stdCopy } from '../../../foundation/language/names/package-paths.ts';
import { Refusal } from '../../refusal.ts';
import type { HostExterns } from './host-natives.ts';

/** The packages a program holds, each at its canonical path with where its own links lead. */
export type MountedPackages = Readonly<
  Record<string, { readonly links: Readonly<Record<string, string>> }>
>;

/**
 * `externs`, keyed as the package mounted at `mount` sees its modules, by the keys a program holding
 * `packages` gives them.
 */
export function mountedExterns(
  externs: HostExterns,
  mount: string,
  packages: MountedPackages,
): HostExterns {
  if (!Object.hasOwn(packages, mount)) {
    throw new Refusal('unknownPackage', `The program holds no package at ${mount}.`);
  }
  const seenByRoot = (name: string) => nameAt(name, mount, packages);
  return Object.fromEntries(
    Object.entries(externs).map(([key, extern]) => {
      const respelled = respelledKey(key, seenByRoot);
      if (respelled === undefined) {
        throw new Refusal(
          'unknownExtern',
          `'${key}' names no extern as the package at ${mount} sees one.`,
        );
      }
      return [respelled, extern];
    }),
  );
}

/**
 * `name`, a declaration's as the package at `mount` spells it, as the root spells it; undefined for
 * one under a mount that package doesn't link.
 */
function nameAt(name: string, mount: string, packages: MountedPackages): string | undefined {
  // The module's last segment runs into the declaration's name, both of which may hold a `.`.
  const folderEnd = name.lastIndexOf('/');
  const place = modulePlaceOf(name.slice(0, folderEnd));
  if (place === undefined) {
    return undefined;
  }
  if (place.copy === stdCopy) {
    return name;
  }
  const copy =
    place.copy === rootCopy
      ? mount
      : mountsOf(place.copy).reduce<string | undefined>(
          (from, link) => (from === undefined ? undefined : packages[from]?.links[link]),
          mount,
        );
  return copy === undefined
    ? undefined
    : `${[copy, ...place.path].join('/')}${name.slice(folderEnd)}`;
}
