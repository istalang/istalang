/**
 * How the copy demands follow values through a flow: what a value is read out of at its base, and
 * through what (each step one `sourcesOf` gives, ../lifetimes/summaries/value-sources.ts), what a
 * call passes at the base of a parameter, and what made a value. Blame (blame.ts), keeps (keeps.ts)
 * and disposals (holders/disposals.ts) read calls alike through these.
 *
 * Two questions walk back over that one relation (`steppedBack`), each stepping through the kinds
 * its answer needs: **read out of** (`readOutOf`), up to the wholes still holding a value as a
 * part, which blame follows to where a holder appeared; and **held inside** (`heldInside`), down to
 * what a value was made of or a call's result holds of its arguments, which tells a keep of a
 * holder what it keeps with it (keeps.ts).
 */

import { nodesReachedFrom } from '../../../../foundation/structures/graphs/reachable.ts';
import type { FlowFunction, Operation, OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';
import { entryValuesOf } from '../flow/entry-values.ts';
import { parameterFilledBy } from '../flow/passed-places.ts';
import {
  type BackSteps,
  holdsPartsInside,
  sourcesOf,
  stepBack,
} from '../lifetimes/summaries/value-sources.ts';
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
  // A value from `clone` is a holder of its own, read out of nothing that holds it.
  const found = nodesReachedFrom([value], (each) =>
    copy.fromClone(each) ? [] : readFrom(copy, summaryAt, each),
  );
  found.delete(value);
  return found;
}

/** What `value` was read or copied out of, one step back (`readOutOf`). */
function readFrom(copy: CopyFlow, summaryAt: SummaryAt, value: ValueId): readonly ValueId[] {
  // A variable, or a temporary each branch of a choice writes, was read out of each source, but
  // never out of what a cursor or a call gave it.
  const steps = isWrittenByName(copy, value) ? variableSteps : temporarySteps;
  return steppedBack(copy, summaryAt, value, steps);
}

/** Steps out of what still holds a temporary as a part (`readFrom`). */
const temporarySteps: BackSteps = {
  part: true,
  made: false,
  iterated: true,
  result: (source) => !source.items && source.relation !== 'movedFrom',
};

/** Steps out of what still holds a variable as a part (`readFrom`). */
const variableSteps: BackSteps = { ...temporarySteps, iterated: false, result: () => false };

/**
 * The values `value` holds inside, itself among them: what it was copied from, made of (a
 * collection's items among them), or given to a call whose result holds it. A value from `clone`
 * is a holder of its own, holding nothing of what it came from, and so is one holding no node
 * (`mayHoldNodes`), a handle's among them, whose state holds what it keeps.
 *
 * Read off the flow, whatever position asks, so only through a variable written once (`originOf`):
 * one written again holds, at some position, none of what an earlier write gave it, and a loop
 * keeping it each pass would seem to keep its first value each time. A variable a value was copied
 * out of counts where `isCurrent` says it still holds that value where the asker stands: each
 * pass of a field loop reads the one loop variable, a value of its own each time.
 */
export function heldInside(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  value: ValueId,
  isCurrent: (variable: ValueId, read: OperationOf<'copy'>) => boolean,
): ReadonlySet<ValueId> {
  return nodesReachedFrom([value], (each) => {
    if (copy.fromClone(each) || !copy.mayHoldNodes(each)) {
      return [];
    }
    const read = copy.flow.values[each]?.kind === 'temporary' ? copy.producerOf(each) : undefined;
    const stale =
      read?.op === 'copy' &&
      copy.flow.values[read.from]?.kind === 'variable' &&
      !isCurrent(read.from, read);
    return stale ? [] : heldBy(copy, summaryAt, each);
  });
}

/** What `value` holds inside, one step back (`heldInside`). */
function heldBy(copy: CopyFlow, summaryAt: SummaryAt, value: ValueId): readonly ValueId[] {
  const { flow } = copy;
  if (
    flow.values[value]?.kind === 'variable' &&
    (copy.writersOf(value).length !== 1 || hasEntryValue(flow, value))
  ) {
    return [];
  }
  // What a choice's temporary holds is what every branch gave it: on the path of one branch it
  // holds nothing of another's, and the keeps are counted on each path.
  const [first, ...others] = producersOf(copy, value).map(
    (producer) => new Set(heldGivenBy(copy, summaryAt, producer)),
  );
  return [...(first ?? [])].filter((each) => others.every((other) => other.has(each)));
}

/** What the value `producer` gives holds inside, one step back. */
function heldGivenBy(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  producer: Operation,
): readonly ValueId[] {
  const sources = sourcesOf(producer, readingOf(copy, summaryAt)).flatMap((source) =>
    stepBack(source, holdingSteps),
  );
  // A collection made holds its parts as items, nodes of their own `sourcesOf` steps over.
  return producer.op === 'make' && !holdsPartsInside(producer.made)
    ? [...sources, ...producer.parts]
    : sources;
}

/** Steps down to what a value holds inside (`heldBy`): never up to the whole a part was read out of. */
const holdingSteps: BackSteps = {
  part: false,
  made: true,
  iterated: false,
  // The argument's own value, not a part read out of it: `xs.filter(…)` holds items of `xs`, each
  // a value of its own, where `wrap(xs)` holds `xs`.
  result: (source) =>
    source.input.kind === 'parameter' &&
    (source.relation === 'reaches' || source.relation === 'aliases'),
};

/** The values `value`'s producers step back to, as `steps` says (the banner). */
function steppedBack(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  value: ValueId,
  steps: BackSteps,
): readonly ValueId[] {
  const reading = readingOf(copy, summaryAt);
  return producersOf(copy, value).flatMap((producer) =>
    sourcesOf(producer, reading).flatMap((source) => stepBack(source, steps)),
  );
}

/** What `sourcesOf` reads of `copy`'s flow. */
function readingOf(copy: CopyFlow, summaryAt: SummaryAt) {
  return {
    flow: copy.flow,
    summaryOf: summaryAt,
    cursorOf: (callee: ValueId) => originOf(copy, callee),
  };
}

/** Whether `value` takes what each of its writes gives: a variable, or a choice's temporary. */
function isWrittenByName(copy: CopyFlow, value: ValueId): boolean {
  return copy.flow.values[value]?.kind === 'variable' || copy.writersOf(value).length > 1;
}

/** The operations giving `value` its value: each write of a variable, a temporary's producer. */
function producersOf(copy: CopyFlow, value: ValueId): readonly Operation[] {
  if (isWrittenByName(copy, value)) {
    return copy.writersOf(value).map(({ operation }) => operation);
  }
  const producer = copy.producerOf(value);
  return producer === undefined ? [] : [producer];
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

/** Whether variable `value` holds a value at `flow`'s entry (`entryValuesOf`). */
function hasEntryValue(flow: FlowFunction, value: ValueId): boolean {
  return entryValuesOf(flow).some((each) => each.value === value);
}
