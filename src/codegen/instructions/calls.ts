/**
 * A `call` as one line of JavaScript (instructions/index.ts): an entry called directly by its
 * function, `f<i>`, given the closure of the instance called, an async one started, an extern's
 * native called, and a function value called through the run.
 */

import type { InstructionOf } from '../../definition/instructions/instruction.ts';
import { type FunctionDefinition, startsExecution } from '../../definition/tables/functions.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { closureCallHelper, directCallArities } from '../calling-convention.ts';
import { register } from '../literal.ts';
import { instanceClosure, slotRead } from './dictionary-reads.ts';

type Call = InstructionOf<'call'>;

/** `call`'s line: its `dst` given what its callee returns. */
export function callLine(functions: readonly FunctionDefinition[], call: Call): string {
  const passed = argumentsOf(call);
  const { callee } = call;
  const count = call.arguments.length;
  switch (callee.kind) {
    case 'function':
      return `${register(call.dst)} = ${entryCall(functions, callee, passed)};`;
    case 'value':
      return `${register(call.dst)} = ${closureCall(register(callee.register), count, passed)};`;
    case 'slot':
      return `${register(call.dst)} = ${closureCall(slotRead(callee), count, passed)};`;
    default: {
      const unhandled: never = callee;
      return unhandled;
    }
  }
}

/** The arguments of a call, an omitted one `undefined`. */
function argumentsOf(call: Call): string {
  return call.arguments
    .map((argument) => {
      switch (argument.kind) {
        case 'omitted':
          return 'undefined';
        case 'value':
          return register(argument.register);
        case 'whenGiven':
          return `${register(argument.condition)} ? ${register(argument.register)} : undefined`;
        default: {
          const unhandled: never = argument;
          return unreachable(`Unknown call argument ${String(unhandled)}.`);
        }
      }
    })
    .join(', ');
}

/**
 * A call of the function value `callee` with `count` arguments, `passed`: as they are through
 * the run's helper for that many (`closureCallHelper`), which runs a plain entry at once, or in an
 * array past `directCallArities`.
 */
function closureCall(callee: string, count: number, passed: string): string {
  return count <= directCallArities
    ? `${closureCallHelper(count)}(${[callee, passed].filter((part) => part !== '').join(', ')})`
    : `callValue(${callee}, [${passed}])`;
}

/** The expression calling the entry `callee` names with `passed`: as its kind is called. */
function entryCall(
  functions: readonly FunctionDefinition[],
  callee: Extract<Call['callee'], { readonly kind: 'function' }>,
  passed: string,
): string {
  const index = callee.function;
  const entry = functions[index];
  const closure = instanceClosure(callee.dictionary);
  const withClosure = [passed, closure].filter((part) => part !== '').join(', ');
  if (entry === undefined || entry.kind === 'extern') {
    return `x${index}(${callee.dictionary === undefined ? passed : withClosure})`;
  }
  return startsExecution(entry)
    ? `start(${index}, [${passed}], ${closure})`
    : `f${index}(${withClosure})`;
}
