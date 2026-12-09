/**
 * What an instruction's code reads of a dictionary (../dictionaries.ts makes the tables, `I` and
 * `D`): a slot's item from the running entry's dictionary `d`, and the instance an operand names, a
 * fixed instance's closure from `I`, a slot's from `d`, the running entry's own from `cl`.
 */

import type {
  DictionaryOperand,
  InstanceOperand,
  SlotRead,
} from '../../definition/tables/dictionaries.ts';
import { register } from '../literal.ts';

/** The instance a dictionary operand names, as code reads it: its closure, and its dictionary. */
interface InstanceRead {
  readonly closure: string;
  readonly dictionary: string;
}

function instanceRead(operand: DictionaryOperand): InstanceRead {
  switch (operand.kind) {
    case 'fixed':
      return { closure: `I[${operand.dictionary}]`, dictionary: String(operand.dictionary) };
    case 'slot': {
      const closure = slotRead(operand);
      return { closure, dictionary: `${closure}.dictionary` };
    }
    case 'own':
      return { closure: 'cl', dictionary: 'cl.dictionary' };
    default: {
      const unhandled: never = operand;
      return unhandled;
    }
  }
}

/** The closure a call of an entry passes it, the instance `operand` names; none for no instance. */
export function instanceClosure(operand: DictionaryOperand | undefined): string {
  return operand === undefined ? 'undefined' : instanceRead(operand).closure;
}

/** A closure of the instance `operand` names, carrying the registers `captures` spells. */
export function closureLiteral(operand: InstanceOperand, captures: string): string {
  if (operand.kind === 'slot') {
    const { closure, dictionary } = instanceRead(operand);
    return `closure(${closure}.function, [${captures}], ${dictionary})`;
  }
  const carried =
    operand.dictionary === undefined ? '' : `, ${instanceRead(operand.dictionary).dictionary}`;
  return `closure(${operand.function}, [${captures}]${carried})`;
}

/** The item slot `read` of the running entry's dictionary holds, at the pass its counter holds. */
export function slotRead({ slot, pass }: SlotRead): string {
  return pass === undefined ? `d[${slot}]` : `d[${slot}][${register(pass)}]`;
}
