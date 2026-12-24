/**
 * The instances of a folded program: each member of a class carrying dictionaries (index.ts) is its
 * shared entry and a dictionary of its own, keyed by the member's key, by which the program is
 * numbered (../keys/key-order.ts). A member of any other class is an instance of its class's entry
 * with no dictionary.
 */

import type { ClosureTarget } from '../../../../definition/references.ts';
import type { DictionaryId, FunctionId } from '../../../../definition/table-ids.ts';
import {
  type InstanceReference,
  instanceRunning,
} from '../../../../definition/tables/instance-reference.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { FoldClass } from './classes.ts';

/**
 * What a closure of an entry runs, by that entry: its class's shared entry, and, while `carrying`
 * holds the class, the member's own dictionary, numbered by its place among those carrying at first.
 */
export function closuresOf(
  classes: readonly FoldClass[],
  carrying: ReadonlySet<FoldClass>,
): (entry: FunctionId) => ClosureTarget {
  const classOf = new Map(classes.flatMap((each) => each.map((member) => [member, each])));
  const dictionaries = new Map<FunctionId, DictionaryId>(
    classes
      .filter((each) => carrying.has(each))
      .flat()
      .map((member, dictionary) => [member, dictionary]),
  );
  return (entry) => {
    const its = classOf.get(entry) ?? unreachable(`Entry ${String(entry)} is in no class.`);
    const dictionary = carrying.has(its) ? dictionaries.get(entry) : undefined;
    return { function: its[0], ...(dictionary === undefined ? {} : { dictionary }) };
  };
}

/** The instance a closure of `target` runs. */
export function instanceOfClosure({
  function: running,
  dictionary,
}: ClosureTarget): InstanceReference {
  return instanceRunning(running, dictionary);
}

/** The instances a program names, each entry's its own where it didn't fold. */
export type InstanceOf = (entry: FunctionId) => InstanceReference;
