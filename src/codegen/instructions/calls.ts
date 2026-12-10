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
import { type InstanceRead, type InstanceScope, instanceRead } from './dictionary-reads.ts';

type Call = InstructionOf<'call'>;

/** What emitting a call reads: the entries, and the instances the running entry names. */
export interface CallScope extends InstanceScope {
  readonly functions: readonly FunctionDefinition[];
}

/** `call`'s line: its `dst` given what its callee returns. */
export function callLine(scope: CallScope, call: Call): string {
  const passed = argumentsOf(call);
  const { callee } = call;
  const count = call.arguments.length;
  if (callee.kind === 'value') {
    return `${register(call.dst)} = ${closureCall(register(callee.register), count, passed)};`;
  }
  const instance = instanceRead(scope, callee);
  const called =
    instance.entry === undefined
      ? closureCall(instance.closure, count, passed)
      : entryCall(scope.functions, { ...instance, entry: instance.entry }, passed);
  return `${register(call.dst)} = ${called};`;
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

/** The expression calling the instance `callee`, of a known entry, with `passed`: as its kind is called. */
function entryCall(
  functions: readonly FunctionDefinition[],
  { entry: index, closure, dictionary }: InstanceRead & { readonly entry: number },
  passed: string,
): string {
  const entry = functions[index];
  const withClosure = [passed, closure].filter((part) => part !== '').join(', ');
  if (entry === undefined || entry.kind === 'extern') {
    return `x${index}(${dictionary === undefined ? passed : withClosure})`;
  }
  return startsExecution(entry)
    ? `start(${index}, [${passed}], ${closure})`
    : `f${index}(${withClosure})`;
}
