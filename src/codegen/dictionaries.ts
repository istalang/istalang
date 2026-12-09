/**
 * A shared entry's dictionary as compiled code reads it (definition/tables/dictionaries.ts): the
 * program makes every instance's closure and every dictionary's items once as it is instantiated
 * (`I`, `D`), so the run reads no table of them, and an entry reading a slot takes its own
 * dictionary's items from the closure it runs as, `d`, as it enters.
 *
 * - Instances' closures are the run's (`instance`, runtime/run/compiled/instances.ts), so a closure
 *   a table names, a type's `dispose` or a start's encoder, is the one code holds.
 * - Dictionaries refer to each other in cycles, so every instance's closure is made before any
 *   item names one.
 */

import { operandsOf } from '../definition/instructions/instruction.ts';
import type {
  Dictionary,
  DictionaryItem,
  DictionaryOperand,
  InstanceOperand,
  SlotRead,
} from '../definition/tables/dictionaries.ts';
import type { CodeFunction } from '../definition/tables/functions.ts';
import type { Value } from '../definition/values/values.ts';
import { constantExpression, literal, register } from './literal.ts';

/** The lines making `dictionaries`' instances, `I`, then their items, `D`, by dictionary and slot. */
export function dictionaryTableLines(
  dictionaries: readonly Dictionary[],
  constants: readonly Value[],
): readonly string[] {
  const instances = dictionaries.map((each, at) => `instance(${each.function}, ${at})`);
  const items = dictionaries.map(
    ({ items: each }) => `[${each.map((item) => itemExpression(item, constants)).join(', ')}]`,
  );
  return [`const I = [${instances.join(', ')}];`, `const D = [${items.join(', ')}];`];
}

/**
 * `item` as code reads it from `d`: an index, a switch's order, a placement, a value, an instance's
 * closure; a field loop's, each pass's item by the pass.
 */
function itemExpression(item: DictionaryItem, constants: readonly Value[]): string {
  switch (item.kind) {
    case 'field':
      return String(item.field);
    case 'passes':
      return `[${item.items.map((each) => itemExpression(each, constants)).join(', ')}]`;
    case 'type':
      return String(item.type);
    case 'variant':
      return String(item.variant);
    case 'targets':
      return literal(item.targets);
    case 'placement':
      return literal(item.placement);
    case 'constant':
      return constantExpression(constants, item.constant);
    case 'instance':
      return item.dictionary === undefined ? `instance(${item.function})` : `I[${item.dictionary}]`;
    case 'signatureType':
      return literal(item);
    default: {
      const unhandled: never = item;
      return unhandled;
    }
  }
}

/** The item slot `read` of the running entry's dictionary holds, at the pass its counter holds. */
export function slotRead({ slot, pass }: SlotRead): string {
  return pass === undefined ? `d[${slot}]` : `d[${slot}][${register(pass)}]`;
}

/** The line taking the running entry's dictionary, where some instruction of it reads a slot. */
export function dictionaryPrologue(entry: CodeFunction): readonly string[] {
  const reads = entry.instructions.some((each) => operandsOf(each).slots.length > 0);
  return reads ? ['  const d = D[cl.dictionary];'] : [];
}

/** The closure a call of an entry passes it, the instance `operand` names; none for no instance. */
export function instanceClosure(operand: DictionaryOperand | undefined): string {
  switch (operand?.kind) {
    case undefined:
      return 'undefined';
    case 'fixed':
      return `I[${operand.dictionary}]`;
    case 'slot':
      return slotRead(operand);
    case 'own':
      return 'cl';
    default: {
      const unhandled: never = operand;
      return unhandled;
    }
  }
}

/** The dictionary a closure of the instance `operand` names carries; undefined for none. */
function closureDictionary(operand: DictionaryOperand | undefined): string | undefined {
  switch (operand?.kind) {
    case undefined:
      return undefined;
    case 'fixed':
      return String(operand.dictionary);
    case 'slot':
      return `${slotRead(operand)}.dictionary`;
    case 'own':
      return 'cl.dictionary';
    default: {
      const unhandled: never = operand;
      return unhandled;
    }
  }
}

/** A closure of the instance `operand` names, carrying the registers `captures` spells. */
export function closureLiteral(operand: InstanceOperand, captures: string): string {
  switch (operand.kind) {
    case 'function': {
      const dictionary = closureDictionary(operand.dictionary);
      const carried = dictionary === undefined ? '' : `, ${dictionary}`;
      return `closure(${operand.function}, [${captures}]${carried})`;
    }
    case 'slot': {
      const instance = slotRead(operand);
      return `closure(${instance}.function, [${captures}], ${instance}.dictionary)`;
    }
    default: {
      const unhandled: never = operand;
      return unhandled;
    }
  }
}
