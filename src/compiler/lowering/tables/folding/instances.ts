/**
 * The instances of a folded program: each member of a class carrying dictionaries (index.ts) is its
 * shared entry and a dictionary of its own, keyed by the member's key, by which the program is
 * numbered (../keys/key-order.ts). A member of any other class is an instance of its class's entry
 * with no dictionary.
 */

import type { DictionaryId, FunctionId } from '../../../../definition/table-ids.ts';
import type { InstanceReference } from '../../../../definition/tables/instance-reference.ts';
import type { FoldClass } from './classes.ts';

/** A member's instance: the entry its class shares, and its own dictionary. */
export interface FoldedInstance {
  readonly function: FunctionId;
  readonly dictionary: DictionaryId;
}

/** The instance of each member of the classes `carrying` dictionaries. */
export function instancesOf(
  carrying: readonly FoldClass[],
): ReadonlyMap<FunctionId, FoldedInstance> {
  const members = carrying.flatMap((each) => {
    const [shared] = each;
    return each.map((member) => ({ member, shared }));
  });
  return new Map(
    members.map(({ member, shared }, dictionary: DictionaryId) => [
      member,
      { function: shared, dictionary },
    ]),
  );
}

/** The instances a program names, each entry's its own where it didn't fold. */
export type InstanceOf = (entry: FunctionId) => InstanceReference;
