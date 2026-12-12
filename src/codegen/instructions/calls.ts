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
  const value = (closure: string) => closureCall(closure, call, passed);
  if (callee.kind === 'value') {
    return `${register(call.dst)} = ${value(register(callee.register))};`;
  }
  const instance = instanceRead(scope, callee);
  const called =
    instance.kind === 'closure'
      ? value(instance.carried.closure)
      : entryCall(scope.functions, instance, passed);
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
        case 'handed':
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
 * `call` of the function value `callee`, its arguments `passed`: as they are through the run's
 * helper for their count (`closureCallHelper`), which runs a plain entry at once; in an array past
 * `directCallArities`, or where it hands one over, which its callee's entry decides how to take
 * (`Run.callValue`).
 */
function closureCall(callee: string, call: Call, passed: string): string {
  const count = call.arguments.length;
  const handed = call.arguments.flatMap((argument, at) => (argument.kind === 'handed' ? [at] : []));
  if (handed.length > 0) {
    return `callValue(${callee}, [${passed}], [${handed.join(', ')}])`;
  }
  return count <= directCallArities
    ? `${closureCallHelper(count)}(${[callee, passed].filter((part) => part !== '').join(', ')})`
    : `callValue(${callee}, [${passed}])`;
}

/** The expression calling the instance `callee`, of a known entry, with `passed`: as its kind is called. */
function entryCall(
  functions: readonly FunctionDefinition[],
  { entry: index, carried }: Extract<InstanceRead, { readonly kind: 'entry' }>,
  passed: string,
): string {
  const entry = functions[index];
  const given = [passed, carried?.closure ?? ''].filter((part) => part !== '').join(', ');
  if (entry !== undefined && entry.kind === 'code' && startsExecution(entry)) {
    return `start(${index}, [${passed}], ${carried?.closure ?? 'undefined'})`;
  }
  return `${entry?.kind === 'code' ? 'f' : 'x'}${index}(${given})`;
}
