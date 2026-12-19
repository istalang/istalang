/**
 * Where a variable whose type may reach a disposable hands its value over at its last use (proposal
 * 25B, rule 3's table): such a variable lets go at its block's end, as its guards rely on (§16), so
 * its last use lets go of it only where its whole value goes on into a receiver let go of no
 * earlier. The one answer, over the flow alone: lowering lets go there (lowering/flow/life-ends.ts,
 * a move where the copy it wrote allows), and the checker's demands read it (holder-ends.ts).
 *
 * - **Its whole value:** the operation copies it as it is (through copies converting nothing),
 *   makes a value of it as a part other than a spread (a struct's field, a tuple's element), or
 *   hands it to a parameter its callee owns (../declared/parameters.ts, `fs = grown(fs)` through
 *   `mut fs`). A part read out of it, a conversion, or an argument the callee borrows leaves the
 *   variable holding what it held, which may reach a disposable.
 * - **Not one in a cell**, whose closures hold it too.
 * - **The receiver:** its own next value (`s = Wrap{inner: s}`), written into the variable by the
 *   next operation; what the flow returns (`return Wrap{inner: x}`), with nothing between but
 *   releases; or a variable the operation copies the value into (`let b = a`), let go of no earlier
 *   than the source on every path on from there: the first release of either lets go of the source,
 *   or the path leaves the flow, whose end lets go of both.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { SignatureParameter } from '../../check.ts';
import { parameterOfArgument } from '../calls/call-bindings.ts';
import type { ResolvedCall } from '../calls/resolved-call.ts';
import { handsOver, ownsParameter } from '../declared/parameters.ts';
import { successorsOf } from './flow-graph.ts';
import type { FlowFunction, OperationOf, ValueId } from './flow-ir.ts';
import type { FlowPosition } from './uses.ts';

/** How a declared function takes its parameters (check.ts `parametersOf`). */
export type ParametersOf = (declaration: FunctionDeclaration) => readonly SignatureParameter[];

/**
 * Whether `variable`, dead past the operation at `at`, hands its value over there (the banner); any
 * other holder liveness.ts ends, a held read, hands nothing over.
 */
export function handsOverAt(
  flow: FlowFunction,
  { variable, at }: { readonly variable: ValueId; readonly at: FlowPosition },
  parametersOf: ParametersOf,
): boolean {
  const { operations, exit } = flow.blocks[at.block] ?? unreachable(`No block ${at.block}.`);
  const operation = operations[at.index];
  const found = flow.values[variable];
  if (
    found?.kind !== 'variable' ||
    found.inCell ||
    operation === undefined ||
    !('into' in operation) ||
    !takesWhole(flow, { variable, at }, parametersOf)
  ) {
    return false;
  }
  const { into } = operation;
  const rest = operations.slice(at.index + 1);
  const [next] = rest;
  if (next?.op === 'copy' && next.from === into && next.into === variable) {
    return true;
  }
  if (rest.every((each) => each.op === 'release')) {
    return exit.kind === 'return' && exit.value === into;
  }
  return (
    operation.op === 'copy' &&
    flow.values[into]?.kind === 'variable' &&
    releasedNoEarlier(flow, { receiver: into, source: variable }, at)
  );
}

/** Whether the operation at `at` takes `variable`'s whole value (the banner). */
function takesWhole(
  flow: FlowFunction,
  { variable, at }: { readonly variable: ValueId; readonly at: FlowPosition },
  parametersOf: ParametersOf,
): boolean {
  const operations = flow.blocks[at.block]?.operations ?? [];
  const copied = (value: ValueId, before: number): boolean => {
    if (value === variable) {
      return true;
    }
    const producer = operations
      .slice(0, before)
      .findLastIndex((each) => 'into' in each && each.into === value);
    const operation = operations[producer];
    return (
      operation?.op === 'copy' && operation.fit === undefined && copied(operation.from, producer)
    );
  };
  const taken = (value: ValueId) => copied(value, at.index);
  const operation = operations[at.index];
  switch (operation?.op) {
    case 'copy':
      return operation.fit === undefined && taken(operation.from);
    case 'make': {
      const spreads = 'spreads' in operation.made ? operation.made.spreads : [];
      return operation.parts.some((part, index) => !spreads.includes(index) && taken(part));
    }
    case 'call':
    case 'callValue':
      return operation.arguments.some(
        (argument, index) =>
          argument.kind === 'value' &&
          taken(argument.value) &&
          handedArgument(flow, { call: operation, index }, parametersOf),
      );
    default:
      return false;
  }
}

/**
 * Whether the call at `at` hands `value`, one of its arguments, to a parameter its callee owns
 * (`handedArgument`), where lowering moves a value at its last use (the checker's holder-ends.ts).
 */
export function handedToCallAt(
  flow: FlowFunction,
  { value, at }: { readonly value: ValueId; readonly at: FlowPosition },
  parametersOf: ParametersOf,
): boolean {
  const operation = flow.blocks[at.block]?.operations[at.index];
  return (
    (operation?.op === 'call' || operation?.op === 'callValue') &&
    operation.arguments.some(
      (argument, index) =>
        argument.kind === 'value' &&
        argument.value === value &&
        handedArgument(flow, { call: operation, index }, parametersOf),
    )
  );
}

/**
 * Whether `call` hands its argument at `index` over (../declared/parameters.ts), as lowering surely
 * passes it: to a parameter a declared function with a body owns (`handsOverParameter`), or a
 * function value's parameter taking it `mut` or `esc` (`handsOverToValue`).
 */
function handedArgument(
  flow: FlowFunction,
  {
    call,
    index,
  }: { readonly call: OperationOf<'call'> | OperationOf<'callValue'>; readonly index: number },
  parametersOf: ParametersOf,
): boolean {
  if (call.op === 'callValue') {
    return handsOverToValue(flow, call, index);
  }
  const filled = parameterOfArgument(call.call.binding).get(index);
  return filled !== undefined && handsOverParameter(call.call, filled, parametersOf);
}

/**
 * Whether a call `call` resolved to hands over what fills its callee's `parameter`: one a declared
 * function with a body owns, filled by an argument. A native's or a requirement's call (its
 * function known per instance) claims none, so nothing lets go where lowering may borrow.
 */
export function handsOverParameter(
  call: Pick<ResolvedCall, 'kind' | 'binding' | 'function'>,
  parameter: number,
  parametersOf: ParametersOf,
): boolean {
  if (call.kind !== 'function' || call.function.isExtern) {
    return false;
  }
  const declared = parametersOf(call.function)[parameter];
  return (
    declared !== undefined &&
    ownsParameter(declared) &&
    call.binding[parameter]?.kind === 'argument'
  );
}

/**
 * Whether `call`, of a function value of `flow`, hands over its argument at `index`: one its
 * callee's type takes `mut` or `esc`, a pack's spread tuple never.
 */
export function handsOverToValue(
  flow: FlowFunction,
  call: OperationOf<'callValue'>,
  index: number,
): boolean {
  const callee = flow.values[call.callee]?.type;
  const passing = callee?.kind === 'function' ? callee.parameters[index]?.passing : undefined;
  return !call.spreads.includes(index) && passing !== undefined && handsOver(passing);
}

/**
 * Whether every path on from the operation at `at` lets go of `source` before, or as, it lets go of
 * `receiver`, or leaves the flow first.
 */
function releasedNoEarlier(
  flow: FlowFunction,
  { receiver, source }: { readonly receiver: ValueId; readonly source: ValueId },
  at: FlowPosition,
): boolean {
  const seen = new Set<number>();
  const pending: FlowPosition[] = [{ block: at.block, index: at.index + 1 }];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const { operations, exit } = flow.blocks[next.block] ?? unreachable(`No block ${next.block}.`);
    const released = operations
      .slice(next.index)
      .find(
        (each) =>
          each.op === 'release' && (each.values.includes(source) || each.values.includes(receiver)),
      );
    if (released?.op === 'release' && !released.values.includes(source)) {
      return false;
    }
    if (released === undefined) {
      for (const to of successorsOf(exit).filter((each) => !seen.has(each))) {
        seen.add(to);
        pending.push({ block: to, index: 0 });
      }
    }
  }
  return true;
}
