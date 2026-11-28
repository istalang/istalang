/**
 * Symlinks made canonical (proposal 18, Identity): a symlinked path takes the identity of the copy
 * its target names. The target is read in the namespace of the manifest that wrote the link, one
 * mount at a time, and each step may itself pass through another symlink, so chains resolve.
 *
 * Each symlink is judged once. A cycle is reported at the link where the walk comes back round,
 * once for the whole loop, and a target naming no copy at the link whose target it is. A symlink
 * leading into either is left unresolved without a second error, so each fault reads once.
 */

import {
  type CopyPath,
  copyIn,
  type LinkKey,
  mountsOf,
} from '../../foundation/language/names/package-paths.ts';
import type { GraphError, LinkSite } from './link-errors.ts';

/** A path a symlink gives, waiting to be made canonical. */
export interface Symlink {
  readonly target: LinkKey;
  readonly site: LinkSite;
}

type Step =
  | { readonly kind: 'copy'; readonly copy: CopyPath }
  | { readonly kind: 'missing' | 'failed' };

const failed: Step = { kind: 'failed' };

/** Each symlinked path's canonical copy, and the faults found on the way. */
export function resolveSymlinks(
  copies: ReadonlyMap<CopyPath, unknown>,
  symlinks: ReadonlyMap<CopyPath, Symlink>,
): { readonly aliases: ReadonlyMap<CopyPath, CopyPath>; readonly errors: readonly GraphError[] } {
  const judged = new Map<CopyPath, Step>();
  const errors: GraphError[] = [];

  const canonical = (path: CopyPath, trail: readonly CopyPath[]): Step => {
    if (copies.has(path)) {
      return { kind: 'copy', copy: path };
    }
    const symlink = symlinks.get(path);
    if (symlink === undefined) {
      return { kind: 'missing' };
    }
    const known = judged.get(path);
    if (known !== undefined) {
      return known;
    }
    const loop = trail.indexOf(path);
    if (loop >= 0) {
      const chain = trail.slice(loop);
      for (const member of chain) {
        judged.set(member, failed);
      }
      errors.push({ kind: 'symlinkCycle', site: symlink.site, chain });
      return failed;
    }
    const step = targetOf(symlink, [...trail, path]);
    // A cycle closed on the way down has judged this symlink failed already; that judgement stands.
    const judgement = judged.get(path) ?? step;
    judged.set(path, judgement);
    return judgement;
  };

  const targetOf = (symlink: Symlink, trail: readonly CopyPath[]): Step => {
    let current = symlink.site.writtenIn;
    for (const mount of mountsOf(symlink.target)) {
      const step = canonical(copyIn(current, mount), trail);
      if (step.kind !== 'copy') {
        if (step.kind === 'missing') {
          errors.push({ kind: 'danglingSymlink', site: symlink.site });
        }
        return failed;
      }
      current = step.copy;
    }
    return { kind: 'copy', copy: current };
  };

  const aliases = new Map<CopyPath, CopyPath>();
  for (const path of symlinks.keys()) {
    const step = canonical(path, []);
    if (step.kind === 'copy') {
      aliases.set(path, step.copy);
    }
  }
  return { aliases, errors };
}
