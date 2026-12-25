/**
 * The entries a function value is made of (index.ts, "A dictionary only where it is read"): what a
 * `closure` instruction names, one an item of its entry's own names for a pass among them, and what
 * a closure value in a table runs. A call names its callee the same way and makes no value of it,
 * so the instructions are read by kind; the tables' values by the one walk that finds a closure.
 *
 * Each instance of a class one is made of has a dictionary, so the closure names its own instance,
 * and another build reading it from a snapshot finds it by that instance's key, whatever became of
 * the members it folded with. Rejected: the member's key beside the closure, which nothing running
 * a merged entry knows; a dictionary for every class of several members, 1.35% of the supplier
 * form's release module where this is 0.28%.
 */

import { operandsOf } from '../../../../definition/instructions/instruction.ts';
import { renumbered } from '../../../../definition/references.ts';
import type { FunctionId } from '../../../../definition/table-ids.ts';
import type { DictionaryItem } from '../../../../definition/tables/dictionaries.ts';
import { type Unfolded, type UnfoldedCode, unfoldedTables } from './unfolded.ts';

/** The entries of `unfolded` a function value is made of (the banner). */
export function valuedEntries(unfolded: Unfolded): ReadonlySet<FunctionId> {
  const valued = new Set<FunctionId>();
  renumbered(unfoldedTables, unfolded, {
    instance: {
      reference: (reference) => reference,
      closure: (target) => {
        valued.add(target.function);
        return target;
      },
    },
  });
  for (const entry of unfolded.functions) {
    for (const made of entry.kind === 'code' ? closuresMadeIn(entry) : []) {
      valued.add(made);
    }
  }
  return valued;
}

/** The entries `entry`'s `closure` instructions name: outright, or through an item of its own. */
function closuresMadeIn(entry: UnfoldedCode): readonly FunctionId[] {
  return entry.instructions.flatMap((each) => {
    if (each.kind !== 'closure') {
      return [];
    }
    const { entries, slots } = operandsOf(each);
    return [...entries, ...slots.flatMap(({ slot }) => namedBy(entry.items?.[slot]))];
  });
}

/** The entries `item` names as instances: its own, or one for each pass. */
function namedBy(item: DictionaryItem | undefined): readonly FunctionId[] {
  if (item?.kind === 'passes') {
    return item.items.flatMap(namedBy);
  }
  return item?.kind === 'instance' && item.instance.kind === 'entry'
    ? [item.instance.function]
    : [];
}
