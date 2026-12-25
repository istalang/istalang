/**
 * How the copy demands follow values through a flow: what a value is read out of at its base, and
 * through what (each step one `sourcesOf` gives, ../lifetimes/summaries/value-sources.ts), what a
 * call passes at the base of a parameter, and what made a value. Blame (blame.ts), keeps (keeps.ts)
 * and disposals (holders/disposals.ts) read calls alike through these.
 */

import { nodesReachedFrom } from '../../../../foundation/structures/graphs/reachable.ts';
import type { FlowFunction, Operation, OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';
import { entryValuesOf } from '../flow/entry-values.ts';
import { parameterFilledBy } from '../flow/passed-places.ts';
import { type BackSteps, sourcesOf, stepBack } from '../lifetimes/summaries/value-sources.ts';
import type { SummaryAt } from './blame.ts';
import type { CopyFlow } from './flow-facts.ts';
import { isReadOutOfArgument } from './result-arguments.ts';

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
  // A value from `clone` is a holder of its own, read out of nothing that holds it.
  const found = nodesReachedFrom([value], (each) =>
    copy.fromClone(each) ? [] : readFrom(copy, summaryAt, each),
  );
  found.delete(value);
  return found;
}

/** The collection the cursor `callee` iterates, where the flow made the cursor with `iterate`. */
export function iteratedBy(copy: CopyFlow, callee: ValueId): ValueId | undefined {
  const cursor = originOf(copy, callee);
  const [iterated] = cursor?.op === 'call' && cursor.role === 'iterate' ? cursor.arguments : [];
  return iterated?.kind === 'value' ? iterated.value : undefined;
}

/** What `value` was read or copied out of, one step back (`readOutOf`). */
function readFrom(copy: CopyFlow, summaryAt: SummaryAt, value: ValueId): readonly ValueId[] {
  const writes = copy.writersOf(value);
  const reading = {
    flow: copy.flow,
    summaryOf: summaryAt,
    cursorOf: (callee: ValueId) => originOf(copy, callee),
  };
  // A variable, or a temporary each branch of a choice writes, was read out of each source, but
  // never out of what a cursor or a call gave it.
  const variable = copy.flow.values[value]?.kind === 'variable' || writes.length > 1;
  const producers = variable
    ? writes.map(({ operation }) => operation)
    : [copy.producerOf(value)].filter((each) => each !== undefined);
  const steps = variable ? variableSteps : temporarySteps;
  return producers.flatMap((producer) =>
    sourcesOf(producer, reading).flatMap((source) => stepBack(source, steps)),
  );
}

/** Steps out of what still holds a temporary as a part (`readFrom`). */
const temporarySteps: BackSteps = {
  part: true,
  made: false,
  iterated: true,
  result: isReadOutOfArgument,
};

/** Steps out of what still holds a variable as a part (`readFrom`). */
const variableSteps: BackSteps = { ...temporarySteps, iterated: false, result: () => false };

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

/** Whether variable `value` holds a value at `flow`'s entry (`entryValuesOf`). */
function hasEntryValue(flow: FlowFunction, value: ValueId): boolean {
  return entryValuesOf(flow).some((each) => each.value === value);
}
