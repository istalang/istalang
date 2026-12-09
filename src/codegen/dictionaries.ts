/**
 * A shared entry's dictionary as compiled code reads it (definition/tables/dictionaries.ts): the
 * run makes every dictionary's items and every instance's closure once (`D`, `I`; emit.ts,
 * runtime/run/compiled/dictionaries.ts), and an entry reading a slot takes its own dictionary's
 * items from the closure it runs as, `d`, as it enters.
 */

import { operandsOf } from '../definition/instructions/instruction.ts';
import type {
  DictionaryOperand,
  InstanceOperand,
  SlotRead,
} from '../definition/tables/dictionaries.ts';
import type { CodeFunction } from '../definition/tables/functions.ts';

/** The item slot `read` of the running entry's dictionary holds. */
export function slotRead({ slot }: SlotRead): string {
  return `d[${slot}]`;
}

/** The line taking the running entry's dictionary, where some instruction of it reads a slot. */
export function dictionaryLines(entry: CodeFunction): readonly string[] {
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
      const carried = dictionary === undefined ? '' : `, dictionary: ${dictionary}`;
      return `{ kind: 'closure', function: ${operand.function}, captures: [${captures}]${carried} }`;
    }
    case 'slot': {
      const instance = slotRead(operand);
      return `{ kind: 'closure', function: ${instance}.function, captures: [${captures}], dictionary: ${instance}.dictionary }`;
    }
    default: {
      const unhandled: never = operand;
      return unhandled;
    }
  }
}
