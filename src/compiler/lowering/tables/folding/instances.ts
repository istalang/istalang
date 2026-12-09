/**
 * The instances of a folded program: each member of a class carrying dictionaries (index.ts) is its
 * shared entry and a dictionary of its own, numbered by the members' keys, so numbering never
 * depends on the order lowering reached them. A member of any other class is an instance of its
 * class's entry with no dictionary.
 */

import type { DictionaryId, FunctionId } from '../../../../definition/table-ids.ts';
import type { InstanceReference } from '../../../../definition/tables/instance-reference.ts';
import { compareOrdered } from '../../../../foundation/language/values/order.ts';
import type { FoldClass } from './classes.ts';

/** A member's instance: the entry its class shares, and its own dictionary. */
export interface FoldedInstance {
  readonly function: FunctionId;
  readonly dictionary: DictionaryId;
}

/** The instance of each member of the classes `carrying` dictionaries, numbered by its key. */
export function instancesOf(
  carrying: readonly FoldClass[],
  keys: readonly string[],
): ReadonlyMap<FunctionId, FoldedInstance> {
  const members = carrying.flatMap((each) => {
    const [shared] = each;
    return each.map((member) => ({ member, shared }));
  });
  members.sort((a, b) => compareOrdered(keys[a.member] ?? '', keys[b.member] ?? ''));
  return new Map(
    members.map(({ member, shared }, dictionary: DictionaryId) => [
      member,
      { function: shared, dictionary },
    ]),
  );
}

/** The instances a program names, each entry's its own where it didn't fold. */
export type InstanceOf = (entry: FunctionId) => InstanceReference;
