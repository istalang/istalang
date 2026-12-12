/**
 * What the closures a flow value may be may write while a call runs them (proposal 25B, rule 7):
 * the captured variables they assign, write a part of or pass by `&`, and the handles whose state
 * they write, directly or through the functions they call (`summaryAt`'s writes).
 *
 * - A temporary has the one operation that computed it, a variable every operation writing it
 *   (surface/flow/uses.ts), a parameter none: it is what the caller passed.
 * - Only copies are followed. A value read out of another, or a call's result, is a value of its own
 *   whose closures nothing here knows: a lambda stored and read back is unseen code.
 */

import type { FunctionCall } from '../../surface/calls/resolved-call.ts';
import { valuesWrittenBy } from '../../surface/flow/flow-graph.ts';
import type {
  FlowFunction,
  Operation,
  OperationOf,
  Place,
  ValueId,
} from '../../surface/flow/flow-ir.ts';
import { usesOf } from '../../surface/flow/uses.ts';
import type { Type } from '../../types/type/index.ts';
import { errorType } from '../../types/type/primitives.ts';

/** The operations writing `value` whole: an assignment, or the operation computing it. */
function producersOf(flow: FlowFunction, value: ValueId): readonly Operation[] {
  return (usesOf(flow).writes.get(value) ?? []).flatMap(
    ({ block, index }) => flow.blocks[block]?.operations[index] ?? [],
  );
}

/** The values `value` may be a copy of, itself included, followed back through copies. */
function copiedFrom(flow: FlowFunction, value: ValueId): ReadonlySet<ValueId> {
  const seen = new Set<ValueId>();
  const pending = [value];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (!seen.has(next)) {
      seen.add(next);
      for (const operation of producersOf(flow, next)) {
        if (operation.op === 'copy') {
          pending.push(operation.from);
        }
      }
    }
  }
  return seen;
}

/** The closures `value` may be: each `make` of one it may be a copy of. */
function closuresOf(flow: FlowFunction, value: ValueId): readonly OperationOf<'make'>[] {
  return [...copiedFrom(flow, value)].flatMap((each) =>
    producersOf(flow, each).filter(
      (operation): operation is OperationOf<'make'> =>
        operation.op === 'make' && operation.made.kind === 'closure',
    ),
  );
}

/** The captured values the closures `value` may be may write (the banner). */
export function writtenBy(flow: FlowFunction, value: ValueId): ReadonlySet<ValueId> {
  const written = new Set<ValueId>();
  for (const { made, parts } of closuresOf(flow, value)) {
    if (made.kind === 'closure') {
      parts.forEach((part, index) => {
        const captured = made.function.captures[index];
        if (captured !== undefined && writes(made.function, captured)) {
          written.add(part);
        }
      });
    }
  }
  return written;
}

/**
 * The types of the handles whose state the closures `value` may be may write, `writesOf` saying
 * what each function they call writes (the banner).
 */
export function handlesWrittenBy(
  flow: FlowFunction,
  value: ValueId,
  writesOf: (call: FunctionCall) => readonly Type[],
): readonly Type[] {
  return closuresOf(flow, value).flatMap(({ made }) =>
    made.kind === 'closure' ? handlesWrittenIn(made.function, writesOf) : [],
  );
}

/** The types of the handles `flow`, and the closures it makes, may write the state of. */
function handlesWrittenIn(
  flow: FlowFunction,
  writesOf: (call: FunctionCall) => readonly Type[],
): readonly Type[] {
  const behind = (place: Place) =>
    place.path[0]?.part.kind === 'behind' ? [flow.values[place.root]?.type ?? unknown] : [];
  return flow.blocks.flatMap(({ operations }) =>
    operations.flatMap((operation): readonly Type[] => {
      switch (operation.op) {
        case 'write':
          return behind(operation.place);
        case 'call':
        case 'callValue':
          return [
            ...operation.arguments.flatMap((each) =>
              each.kind === 'place' ? behind(each.place) : [],
            ),
            ...(operation.op === 'call' && operation.call.kind === 'function'
              ? writesOf(operation.call)
              : []),
          ];
        case 'make':
          return operation.made.kind === 'closure'
            ? handlesWrittenIn(operation.made.function, writesOf)
            : [];
        default:
          return [];
      }
    }),
  );
}

/** A handle of a type not known: any handle may be it. */
const unknown: Type = errorType;

/**
 * Whether `flow` may write `variable`: an operation writing it (flow-graph.ts), or a closure it makes
 * that may.
 */
function writes(flow: FlowFunction, variable: ValueId): boolean {
  return flow.blocks.some(({ operations }) =>
    operations.some(
      (operation) =>
        valuesWrittenBy(operation).includes(variable) ||
        (operation.op === 'make' &&
          operation.made.kind === 'closure' &&
          operation.parts.includes(variable) &&
          writtenBy(flow, operation.into).has(variable)),
    ),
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
