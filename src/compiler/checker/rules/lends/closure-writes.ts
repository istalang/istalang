/**
 * What the closures a flow value may be may write while a call runs them (proposal 25B, rule 7),
 * as their summaries say (`Lifetimes.closureSummaryOf`): the captured variables they reassign or
 * open, and the handles whose state they write, through whatever they call.
 *
 * - **Which closures:** those it may be a copy of, followed back through the copies binding it. A
 *   temporary has the one operation that computed it, a variable every operation writing it
 *   (surface/flow/uses.ts), a parameter none: it is what the caller passed. A value read out of
 *   another, or a call's result, is one whose closures nothing here knows: a lambda stored and read
 *   back is unseen code, left to P4a.
 * - **A closure's captures** are its inputs by position, the `make`'s parts in that order: a
 *   captured `let`'s cell or a captured value.
 */

import type { FlowFunction, Operation, OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';
import { usesOf } from '../../surface/flow/uses.ts';
import type { Type } from '../../types/type/index.ts';
import { rootInput } from '../lifetimes/input.ts';
import type { Summary } from '../lifetimes/summaries/summary.ts';

/** What a closure made in the flow being checked does, by its flow. */
export type ClosureSummaries = (closure: FlowFunction) => Summary | undefined;

/** What the closures a value may be may write. */
export interface ClosureWrites {
  /** The values they capture that they may reassign or open. */
  readonly captured: ReadonlySet<ValueId>;
  /** The types of the handles whose state they may write; `anything` where a summary is missing. */
  readonly handles: readonly Type[] | 'anything';
}

/** What the closures `value` may be may write (the banner). */
export function closureWrites(
  flow: FlowFunction,
  value: ValueId,
  summaries: ClosureSummaries,
): ClosureWrites {
  const captured = new Set<ValueId>();
  const handles: Type[] = [];
  for (const { made, parts } of closuresOf(flow, value)) {
    const summary = made.kind === 'closure' ? summaries(made.function) : undefined;
    if (summary === undefined) {
      return { captured: new Set(parts), handles: 'anything' };
    }
    for (const index of capturesWrittenIn(summary)) {
      const part = parts[index];
      if (part !== undefined) {
        captured.add(part);
      }
    }
    handles.push(...summary.writes.map(({ type }) => type));
  }
  return { captured, handles };
}

/** The positions of the captures `summary` reassigns or opens. */
function capturesWrittenIn(summary: Summary): readonly number[] {
  return [...summary.reassigns, ...summary.opens.map(({ input }) => input)].flatMap((input) => {
    const root = rootInput(input);
    return root.kind === 'capture' || root.kind === 'cell' ? [root.index] : [];
  });
}

/** The operations writing `value` whole: an assignment, or the operation computing it. */
function producersOf(flow: FlowFunction, value: ValueId): readonly Operation[] {
  return (usesOf(flow).writes.get(value) ?? []).flatMap(
    ({ block, index }) => flow.blocks[block]?.operations[index] ?? [],
  );
}

/** The `make`s of the closures `value` may be (the banner). */
function closuresOf(flow: FlowFunction, value: ValueId): readonly OperationOf<'make'>[] {
  const seen = new Set<ValueId>();
  const makes: OperationOf<'make'>[] = [];
  const pending = [value];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (!seen.has(next)) {
      seen.add(next);
      for (const operation of producersOf(flow, next)) {
        if (operation.op === 'copy') {
          pending.push(operation.from);
        } else if (operation.op === 'make' && operation.made.kind === 'closure') {
          makes.push(operation);
        }
      }
    }
  }
  return makes;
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
