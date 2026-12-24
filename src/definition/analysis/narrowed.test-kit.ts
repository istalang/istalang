/**
 * A Definition narrowed to some of its starts: what they reach (reached.test-kit.ts), in the order
 * the whole keeps it, so a program of a batch runs without the batch's others, and nothing is
 * compiled again. No build narrows so: lowering narrows one to its starts as it lowers them.
 *
 * - **An entry's `body`** names its family's entry of least key, which the starts may not reach: a
 *   narrowed family's is the least of those it keeps, whose closures `==` still reads alike (§6.4).
 * - A program serving jobs is given whole: its job server's entry is no start's to keep.
 * - Modules are all kept, since a run reads them only for places.
 */

import { unreachable } from '../../foundation/structures/unreachable.ts';
import { renumbered } from '../references.ts';
import { type Definition, tables } from '../tables/index.ts';
import { reachedFromStarts } from './reached.test-kit.ts';

/** `definition`, a program's, keeping the starts keyed `keys` alone, and `main` where it is one. */
export function narrowedTo(definition: Definition, keys: readonly string[]): Definition {
  const { purpose } = definition;
  if (purpose.kind !== 'program' || purpose.jobServer !== undefined) {
    return definition;
  }
  const reached = reachedFromStarts(definition, keys);
  const functions = inOrder(reached.functions);
  const types = inOrder(reached.types);
  const constants = inOrder(reached.constants);
  const dictionaries = inOrder(reached.dictionaries);
  const main = purpose.main !== undefined && keys.includes(purpose.main) ? purpose.main : undefined;
  const kept: Definition = {
    ...definition,
    functions: withKeptBodies(definition, functions),
    functionKeys: at(definition.functionKeys, functions),
    types: at(definition.types, types),
    typeKeys: at(definition.typeKeys, types),
    constants: at(definition.constants, constants),
    dictionaries: at(definition.dictionaries, dictionaries),
    dictionaryKeys: at(definition.dictionaryKeys, dictionaries),
    starts: definition.starts.filter(({ key }) => keys.includes(key)),
    purpose: { kind: 'program', ...(main === undefined ? {} : { main }) },
  };
  return renumbered(tables, kept, {
    function: placeIn(functions),
    type: placeIn(types),
    constant: placeIn(constants),
    dictionary: placeIn(dictionaries),
  });
}

/** The entries at `functions`, each naming as its `body` one of them (the banner). */
function withKeptBodies(
  definition: Definition,
  functions: readonly number[],
): Definition['functions'] {
  const least = new Map<number, number>();
  return functions.map((index) => {
    const entry = definition.functions[index] ?? unreachable(`No function ${index}.`);
    const { body, ...rest } = entry;
    const family = body ?? index;
    const first = least.get(family);
    if (first === undefined) {
      least.set(family, index);
      return rest;
    }
    return { ...rest, body: first };
  });
}

function inOrder(indices: ReadonlySet<number>): readonly number[] {
  return [...indices].toSorted((first, second) => first - second);
}

function at<Entry>(table: readonly Entry[], indices: readonly number[]): Entry[] {
  return indices.map((index) => table[index] as Entry);
}

/** Where each of `kept` comes to stand. */
function placeIn(kept: readonly number[]): (index: number) => number {
  const places = new Map(kept.map((index, place) => [index, place]));
  return (index) => places.get(index) ?? unreachable(`${index} is referred to but not kept.`);
}
