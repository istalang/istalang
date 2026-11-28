/**
 * The lock a graph calls for, and how a written lock falls short of it (proposal 18, Lockfile).
 * Both the stale-lock error and `ista vendor`'s choice of what to fetch and prune ask this one
 * question, so it has this one home. A graph's copies always answer the sources their links write
 * (resolution asks again for any that don't), so an entry is changed exactly when it differs from
 * the graph's.
 */

import type { CopyPath } from '../../foundation/language/names/package-paths.ts';
import { compareOrdered } from '../../foundation/language/values/order.ts';
import { type Lock, type Locked, sameLocked } from '../lock.ts';
import type { PackageGraph } from './graph.ts';

/** Where a written lock and a graph disagree, each list sorted by copy path. */
export interface LockDifference {
  readonly missing: readonly CopyPath[];
  readonly extra: readonly CopyPath[];
  readonly changed: readonly CopyPath[];
}

/** The lock `graph` calls for: one entry per copy, in copy-path order. */
export function lockOf(graph: PackageGraph): Lock {
  const entries = [...graph.copies].map(([copy, { manifest, pinned }]): [CopyPath, Locked] => [
    copy,
    { name: manifest.name, version: manifest.version, source: pinned },
  ]);
  return new Map(entries);
}

/** How `lock` differs from the lock `graph` calls for; all empty when it is current. */
export function staleEntriesOf(graph: PackageGraph, lock: Lock): LockDifference {
  const wanted = lockOf(graph);
  const missing = [...wanted.keys()].filter((copy) => !lock.has(copy));
  const extra = [...lock.keys()].filter((copy) => !wanted.has(copy));
  const changed = [...wanted].filter(([copy, entry]) => {
    const written = lock.get(copy);
    return written !== undefined && !sameLocked(written, entry);
  });
  return {
    missing: missing.toSorted(compareOrdered),
    extra: extra.toSorted(compareOrdered),
    changed: changed.map(([copy]) => copy).toSorted(compareOrdered),
  };
}
