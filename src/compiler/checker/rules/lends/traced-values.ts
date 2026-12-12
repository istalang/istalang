/**
 * What a flow value may be, followed back through the copies binding it (proposal 25B, rule 7): the
 * closures it may be and the captured variables they may write, or the function parameter it is.
 *
 * - A temporary has the one operation that computed it. A variable has every operation writing it,
 *   and a parameter none: it is what the caller passed.
 * - Only copies are followed. A value read out of another, or a call's result, is a value of its own
 *   whose closures nothing here knows: a lambda stored and read back is unseen code.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { FlowFunction, Operation, ValueId } from '../../surface/flow/flow-ir.ts';

const producers = new WeakMap<FlowFunction, ReadonlyMap<ValueId, readonly Operation[]>>();

/** The operations writing each value of `flow`, by value. */
function producersOf(flow: FlowFunction): ReadonlyMap<ValueId, readonly Operation[]> {
  return memo(producers, flow, () => {
    const writing = new Map<ValueId, Operation[]>();
    for (const { operations } of flow.blocks) {
      for (const operation of operations) {
        if ('into' in operation) {
          memo(writing, operation.into, () => []).push(operation);
        }
      }
    }
    return writing;
  });
}

/** The values `value` may be a copy of, itself included, followed back through copies. */
function copiedFrom(flow: FlowFunction, value: ValueId): ReadonlySet<ValueId> {
  const seen = new Set<ValueId>();
  const pending = [value];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (!seen.has(next)) {
      seen.add(next);
      for (const operation of producersOf(flow).get(next) ?? []) {
        if (operation.op === 'copy') {
          pending.push(operation.from);
        }
      }
    }
  }
  return seen;
}

/**
 * The captured values the closures `value` may be may write: assign, write a part of, pass by `&`,
 * or give a closure of their own that does.
 */
export function writtenBy(flow: FlowFunction, value: ValueId): ReadonlySet<ValueId> {
  const written = new Set<ValueId>();
  for (const each of copiedFrom(flow, value)) {
    for (const operation of producersOf(flow).get(each) ?? []) {
      if (operation.op === 'make' && operation.made.kind === 'closure') {
        const { function: closure } = operation.made;
        operation.parts.forEach((part, index) => {
          const captured = closure.captures[index];
          if (captured !== undefined && writes(closure, captured)) {
            written.add(part);
          }
        });
      }
    }
  }
  return written;
}

/** Whether `flow` may write `variable` (`writtenBy`). */
function writes(flow: FlowFunction, variable: ValueId): boolean {
  return flow.blocks.some(({ operations }) =>
    operations.some((operation) => {
      switch (operation.op) {
        case 'write':
          return operation.place.root === variable;
        case 'call':
        case 'callValue':
          return operation.arguments.some(
            (argument) => argument.kind === 'place' && argument.place.root === variable,
          );
        case 'make':
          return (
            operation.made.kind === 'closure' &&
            operation.parts.includes(variable) &&
            writtenBy(flow, operation.into).has(variable)
          );
        default:
          return 'into' in operation && operation.into === variable;
      }
    }),
  );
}

/**
 * The position of the parameter `value` is, where it is one the flow never writes again; undefined
 * for any other value.
 */
export function parameterOf(flow: FlowFunction, value: ValueId): number | undefined {
  const positions = [...copiedFrom(flow, value)].flatMap((each) => {
    const position = flow.parameters.indexOf(each);
    return position >= 0 && (producersOf(flow).get(each) ?? []).length === 0 ? [position] : [];
  });
  const [position] = positions;
  return positions.length === 1 && writtenOnce(flow, value) ? position : undefined;
}

/** Whether every value `value` may be a copy of is written at most once, a parameter not at all. */
function writtenOnce(flow: FlowFunction, value: ValueId): boolean {
  return [...copiedFrom(flow, value)].every(
    (each) => (producersOf(flow).get(each) ?? []).length <= 1,
  );
}

/** The flows of the closures `flow` makes, at any depth. */
export function nestedFlowsOf(flow: FlowFunction): readonly FlowFunction[] {
  return flow.blocks.flatMap(({ operations }) =>
    operations.flatMap((operation) =>
      operation.op === 'make' && operation.made.kind === 'closure'
        ? [operation.made.function, ...nestedFlowsOf(operation.made.function)]
        : [],
    ),
  );
}
