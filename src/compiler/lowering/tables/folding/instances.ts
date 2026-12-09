/**
 * The instances of a folded program: each member of a class of two or more is its shared entry and a
 * dictionary of its own, numbered by the members' keys (index.ts), so numbering never depends on the
 * order lowering reached them. An entry alone in its class is its own instance, with no dictionary
 * unless it carries items of its own (index.ts).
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

/**
 * The instance of each member of a class of two or more, or alone carrying items (`carriesItems`),
 * its dictionary numbered by its key.
 */
export function instancesOf(
  classes: readonly FoldClass[],
  keys: readonly string[],
  carriesItems: (entry: FunctionId) => boolean,
): ReadonlyMap<FunctionId, FoldedInstance> {
  const members = classes.flatMap((each) => {
    const [shared] = each;
    return each.length > 1 || carriesItems(shared)
      ? each.map((member) => ({ member, shared }))
      : [];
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
