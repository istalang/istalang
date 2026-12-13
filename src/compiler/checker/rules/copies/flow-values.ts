/**
 * How the copy demands follow values through a flow and a callee's summary: what a value is read
 * out of at its base, what a call passes at the base of a parameter, which parameter an input of a
 * summary is read out of, and what made a value. Blame (blame.ts), keeps (keeps.ts) and disposals
 * (holders/disposals.ts) read calls alike through these.
 */

import { transientsOf } from '../../surface/flow/flow-graph.ts';
import type { FlowFunction, Operation, OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';
import { argumentFilling, parameterFilledBy } from '../flow/passed-places.ts';
import type { Input } from '../lifetimes/input.ts';
import type { SummaryAt } from './blame.ts';
import type { CopyFlow } from './flow-facts.ts';

/** The variable or computed value `value` is read out of at its base, through copies and reads. */
export function rootOf(copy: CopyFlow, value: ValueId): ValueId | undefined {
  if (copy.flow.values[value]?.kind !== 'temporary') {
    return value;
  }
  const producer = copy.producerOf(value);
  if (producer?.op === 'copy' || producer?.op === 'read') {
    return rootOf(copy, producer.from);
  }
  return value;
}

/**
 * The operation that made `value`, through the copies handing it on: a variable's one write, a
 * temporary's producer; none for a variable written more than once, or one holding a value at the
 * flow's entry (a parameter, a capture, `self`, a transient), whose one write may come after reads
 * of what it was given.
 */
export function originOf(copy: CopyFlow, value: ValueId): Operation | undefined {
  const { flow } = copy;
  if (flow.values[value]?.kind !== 'variable') {
    const producer = copy.producerOf(value);
    return producer?.op === 'copy' ? originOf(copy, producer.from) : producer;
  }
  const writes = copy.writersOf(value);
  const [written] = writes.length === 1 && !hasEntryValue(flow, value) ? writes : [];
  return written?.operation.op === 'copy'
    ? originOf(copy, written.operation.from)
    : written?.operation;
}

/**
 * The values `value` was read out of, which still hold it as a part, and those it was copied from:
 * through copies, reads, a call
 * whose result its summary relates to an argument (an element `xs[i]`, a getter), and a cursor's
 * call, out of what its `iterate` was given.
 */
export function readOutOf(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  value: ValueId,
): ReadonlySet<ValueId> {
  const found = new Set<ValueId>();
  const visit = (each: ValueId): void => {
    // A value from `clone` is a holder of its own, read out of nothing that holds it.
    if (!found.has(each)) {
      found.add(each);
      if (!copy.fromClone(each)) {
        readFrom(copy, summaryAt, each).forEach(visit);
      }
    }
  };
  visit(value);
  found.delete(value);
  return found;
}

/** What `value` was read or copied out of, one step back (`readOutOf`). */
function readFrom(copy: CopyFlow, summaryAt: SummaryAt, value: ValueId): readonly ValueId[] {
  const writes = copy.writersOf(value);
  // A variable, or a temporary each branch of a choice writes, was read out of each source.
  if (copy.flow.values[value]?.kind === 'variable' || writes.length > 1) {
    return writes.flatMap(({ operation }) =>
      operation.op === 'copy' || operation.op === 'read' ? [operation.from] : [],
    );
  }
  const origin = copy.producerOf(value);
  switch (origin?.op) {
    case 'copy':
    case 'read':
      return [origin.from];
    case 'callValue': {
      const cursor = originOf(copy, origin.callee);
      const [iterated] = cursor?.op === 'call' && cursor.role === 'iterate' ? cursor.arguments : [];
      return iterated?.kind === 'value' ? [iterated.value] : [];
    }
    case 'call': {
      const summary = origin.call.kind === 'function' ? summaryAt(origin.call) : undefined;
      return (summary?.result.relations ?? []).flatMap(({ input, relation }) => {
        const index = relation === 'movedFrom' ? undefined : rootParameterOf(input);
        const argument = index === undefined ? undefined : argumentFilling(origin, index);
        return argument === undefined ? [] : [argument];
      });
    }
    default:
      return [];
  }
}

/** The value at the base of what `call` passes for its parameter at `index`, by value or `&`. */
export function argumentRoot(
  copy: CopyFlow,
  call: OperationOf<'call'> | OperationOf<'callValue'>,
  index: number,
): ValueId | undefined {
  const position = call.arguments.findIndex((_, each) => parameterFilledBy(call, each) === index);
  const argument = call.arguments[position];
  if (argument === undefined) {
    return undefined;
  }
  return argument.kind === 'place' ? argument.place.root : rootOf(copy, argument.value);
}

/** The parameter `input` is read out of at its base, through any part. */
export function rootParameterOf(input: Input): number | undefined {
  if (input.kind === 'parameter') {
    return input.index;
  }
  return input.kind === 'path' ? rootParameterOf(input.of) : undefined;
}

/**
 * Whether variable `value` holds a value at `flow`'s entry, before any write of the flow's: a
 * parameter, a capture, `self`, a transient.
 */
export function hasEntryValue(flow: FlowFunction, value: ValueId): boolean {
  return (
    flow.parameters.includes(value) ||
    flow.captures.includes(value) ||
    flow.self === value ||
    transientsOf(flow).includes(value)
  );
}
