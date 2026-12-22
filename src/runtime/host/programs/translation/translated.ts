/**
 * What reading a snapshot in the running program gives (index.ts): the snapshot in its terms, and
 * what only its code can finish (settle.ts). Apart from the translation, which a program reading
 * its own snapshots alone never runs.
 */

import type { FieldsEntry } from '../../../../definition/tables/instance-reference.ts';
import type { Snapshot } from '../../instances/snapshot/format.ts';

/** A row whose declaration computes some of its fields: which, by position, and how. */
export interface Unfinished {
  readonly missing: readonly number[];
  readonly defaults: FieldsEntry;
  /** The type or variant it is of, as a refusal names it. */
  readonly of: string;
}

/** A snapshot in another program's terms, and what its code finishes (settle.ts). */
export interface Translated {
  readonly snapshot: Snapshot;
  /** The nodes with fields still to compute, by their ids. */
  readonly unfinished: ReadonlyMap<number, Unfinished>;
  /** The nodes that are maps whose keys' type lost a field, by id, so two may be equal now. */
  readonly rekeyed: readonly number[];
  /** The objects a dropped field held, disposed unless something else holds them. */
  readonly released: readonly number[];
}

/** `snapshot`, its own program's, as it is. */
export function asItIs(snapshot: Snapshot): Translated {
  return { snapshot, unfinished: new Map(), rekeyed: [], released: [] };
}
