/**
 * A Definition numbered by its entries' keys (docs/arch/definition.md, "Names"), so an entry's
 * number depends on which entries the program holds, never on the order lowering reached them,
 * and what a snapshot persists by number is read through the entries' keys
 * (definition/run/legend.ts).
 *
 * - **Functions, types and dictionaries**, by one rule: each by its key's spelling, so entries
 *   spelled alike stand together, which a built module compresses by: ordered by their keys'
 *   numbers instead, a large form's module was 11 KB larger in brotli, a fifth. The Definition
 *   keeps each key as its number (definition/keys/key-numbers.ts; `functionKeys`, `typeKeys`,
 *   `dictionaryKeys`), by which another build finds the entry. Two keys of one kind with one
 *   number are a bug lowering can't recover from.
 * - **Modules** by their ids, and **constants** by their persisted text once they refer to
 *   functions and types by their new numbers: neither is persisted by number.
 * - Every reference moves with its entry (definition/references.ts), and a constant nothing
 *   references is dropped (definition/tables/referenced-constants.ts).
 */

import { z } from 'zod';
import { encodeJson } from '../../../../definition/formats/codec.ts';
import { keyNumberOf } from '../../../../definition/keys/key-numbers.ts';
import { type Renumbering, renumbered } from '../../../../definition/references.ts';
import {
  type Definition,
  tables,
  type UnnumberedDefinition,
} from '../../../../definition/tables/index.ts';
import { withReferencedConstants } from '../../../../definition/tables/referenced-constants.ts';
import { value } from '../../../../definition/values/on-disk.ts';
import { compareOrdered } from '../../../../foundation/language/values/order.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';

/** The spelled keys of a Definition's functions, types and dictionaries, by their numbers so far. */
export interface SpelledKeys {
  readonly functions: readonly string[];
  readonly types: readonly string[];
  readonly dictionaries: readonly string[];
}

/** `lowered`, numbered by its entries' keys. */
export function orderedByKeys(lowered: UnnumberedDefinition, spelled: SpelledKeys): Definition {
  const unkeyed = { functionKeys: [], typeKeys: [], dictionaryKeys: [] };
  const definition = withReferencedConstants({ ...lowered, ...unkeyed });
  const functions = numbered('Functions', spelled.functions);
  const types = numbered('Types', spelled.types);
  const dictionaries = numbered('Dictionaries', spelled.dictionaries);
  const module = positions(orderOf(definition.modules.map(({ id }) => id)));
  const renumbering: Renumbering = {
    function: functions.landing,
    type: types.landing,
    dictionary: dictionaries.landing,
    module,
  };
  const constants = definition.constants.map((each) => renumbered(value, each, renumbering));
  const constantOrder = orderOf(constants.map((each) => encodeJson(z.encode(value, each))));
  const constant = positions(constantOrder);
  const moved = renumbered(tables, { ...definition, ...unkeyed }, { ...renumbering, constant });
  return {
    ...moved,
    modules: inOrder(moved.modules, module),
    types: inOrder(moved.types, types.landing),
    functions: inOrder(moved.functions, functions.landing),
    dictionaries: inOrder(moved.dictionaries, dictionaries.landing),
    functionKeys: inOrder(functions.numbers, functions.landing),
    typeKeys: inOrder(types.numbers, types.landing),
    dictionaryKeys: inOrder(dictionaries.numbers, dictionaries.landing),
    constants: inOrder(moved.constants, constant),
  };
}

/** A table's keys' numbers, and where each entry lands ordered by them. */
interface Numbered {
  readonly numbers: readonly bigint[];
  readonly landing: (old: number) => number;
}

/** The entries keyed `spelled`, of a table holding `kind`, numbered by key. */
function numbered(kind: string, spelled: readonly string[]): Numbered {
  const numbers = spelled.map(keyNumberOf);
  const byNumber = new Map<bigint, string>();
  numbers.forEach((number, at) => {
    const known = byNumber.get(number);
    if (known !== undefined) {
      unreachable(`${kind} ${known} and ${spelled[at]} have one key's number.`);
    }
    byNumber.set(number, spelled[at] ?? '');
  });
  return { numbers, landing: positions(orderOf(spelled)) };
}

/** The indexes of `keys`, ascending by key. */
function orderOf(keys: readonly string[]): readonly number[] {
  return keys
    .map((key, at) => ({ key, at }))
    .sort((a, b) => compareOrdered(a.key, b.key))
    .map(({ at }) => at);
}

/** Where each old index lands, given the old indexes in their new order. */
function positions(order: readonly number[]): (old: number) => number {
  const landing: number[] = [];
  order.forEach((old, at) => {
    landing[old] = at;
  });
  return (old) => landing[old] ?? unreachable(`Nothing numbered ${String(old)} was ordered.`);
}

/** `entries`, each moved to where `landing` puts it. */
function inOrder<T>(entries: readonly T[], landing: (old: number) => number): T[] {
  const moved: T[] = [];
  entries.forEach((entry, old) => {
    moved[landing(old)] = entry;
  });
  return moved;
}
