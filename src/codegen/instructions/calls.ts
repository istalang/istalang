/**
 * A `call` as one line of JavaScript (instructions/index.ts): an entry called directly by its
 * function, `f<i>`, given the closure of the instance called, an async one started, an extern's
 * native called, and a function value called through the run.
 *
 * A counted register a call hands over (`handed`) is emptied before the call, its value passed from
 * a local, so a panic the callee passes over lets go of it once, in the callee that owns it.
 */

import type { InstructionOf } from '../../definition/instructions/instruction.ts';
import { type FunctionDefinition, startsExecution } from '../../definition/tables/functions.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { closureCallHelper, directCallArities } from '../calling-convention.ts';
import { type InstanceRead, type InstanceScope, instanceRead } from './dictionary-reads.ts';
import { type HolderScope, holdsCounted } from './holders.ts';

type Call = InstructionOf<'call'>;

/** What emitting a call reads: the entries, and the instances the running entry names. */
export interface CallScope extends InstanceScope {
  readonly functions: readonly FunctionDefinition[];
}

/** `call`'s line: its `dst` given what its callee returns, what it hands over emptied first. */
export function callLine(scope: CallScope & HolderScope, call: Call): string {
  const emptied = call.arguments.flatMap((argument, at) =>
    argument.kind === 'handed' && holdsCounted(scope, argument.register)
      ? [{ at, from: scope.nameOf(argument.register) }]
      : [],
  );
  const handed = new Map(emptied.map(({ at }) => [at, `h${at}`]));
  const line = `${scope.nameOf(call.dst)} = ${calleeCall(scope, call, argumentsOf(scope, call, handed))};`;
  if (emptied.length === 0) {
    return line;
  }
  const taken = emptied.map(({ at, from }) => `const h${at} = ${from}; ${from} = undefined;`);
  return `{ ${taken.join(' ')} ${line} }`;
}

/** What calls `call`'s callee with `passed`. */
function calleeCall(scope: CallScope & HolderScope, call: Call, passed: string): string {
  const { callee } = call;
  if (callee.kind === 'value') {
    return closureCall(scope.nameOf(callee.register), call, passed);
  }
  const instance = instanceRead(scope, callee);
  return instance.kind === 'closure'
    ? closureCall(instance.carried.closure, call, passed)
    : entryCall(scope.functions, instance, passed);
}

/** The arguments of a call, an omitted one `undefined`, one handed over from its local in `handed`. */
function argumentsOf(scope: HolderScope, call: Call, handed: ReadonlyMap<number, string>): string {
  return call.arguments
    .map((argument, at) => {
      switch (argument.kind) {
        case 'omitted':
          return 'undefined';
        case 'value':
          return scope.nameOf(argument.register);
        case 'handed':
          return handed.get(at) ?? scope.nameOf(argument.register);
        case 'whenGiven':
          return `${scope.nameOf(argument.condition)} ? ${scope.nameOf(argument.register)} : undefined`;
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
