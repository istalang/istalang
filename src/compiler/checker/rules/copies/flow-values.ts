/**
 * How the copy demands follow values through a flow and a callee's summary: what a value is read
 * out of at its base, what a call passes for a parameter, and which parameter an input of a summary
 * is or is read out of, and what made a value. Blame (blame.ts), keeps (kept-twice.ts) and events
 * (events.ts) read calls alike through these.
 */

import type { Operation, OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';
import { parameterFilledBy } from '../flow/passed-places.ts';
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
 * Whether a value made as `made` holds its parts inside its own node: no collection, whose items
 * are nodes of their own (lifetimes/analysis/grains/nodes.ts).
 */
export function holdsPartsInside(made: OperationOf<'make'>['made']): boolean {
  return made.kind !== 'array' && made.kind !== 'map';
}

/**
 * The operation that made `value`, through the copies handing it on: a variable's one write, a
 * temporary's producer; none for a variable written more than once, or for copies going round
 * (`t = a; a = b; b = t` over places given by `&`), which no operation made.
 */
export function originOf(copy: CopyFlow, value: ValueId): Operation | undefined {
  const seen = new Set<ValueId>();
  let next: ValueId | undefined = value;
  while (next !== undefined && !seen.has(next)) {
    seen.add(next);
    const writes = copy.writersOf(next);
    const [written] = writes.length === 1 ? writes : [];
    const producer: Operation | undefined =
      copy.flow.values[next]?.kind === 'variable' ? written?.operation : copy.producerOf(next);
    if (producer?.op !== 'copy') {
      return producer;
    }
    next = producer.from;
  }
  return undefined;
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

/** What `call` passes for its parameter at `index`: the value, where it passes one. */
export function argumentFilling(
  call: OperationOf<'call'> | OperationOf<'callValue'>,
  index: number,
): ValueId | undefined {
  const position = call.arguments.findIndex((_, each) => parameterFilledBy(call, each) === index);
  const argument = call.arguments[position];
  return argument?.kind === 'value' ? argument.value : undefined;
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

/** The parameter whose own value `input` is, or a part inside its value, never behind a handle. */
export function ownParameterOf(input: Input): number | undefined {
  if (input.kind === 'parameter') {
    return input.index;
  }
  if (input.kind !== 'path' || input.part.kind === 'behind' || input.part.kind === 'given') {
    return undefined;
  }
  return ownParameterOf(input.of);
}

/** The parameter `input` is read out of at its base, through any part. */
export function rootParameterOf(input: Input): number | undefined {
  if (input.kind === 'parameter') {
    return input.index;
  }
  return input.kind === 'path' ? rootParameterOf(input.of) : undefined;
}

/** The call that made `value`, through the copies handing it on. */
export function producingCall(copy: CopyFlow, value: ValueId): OperationOf<'call'> | undefined {
  const origin = originOf(copy, value);
  return origin?.op === 'call' ? origin : undefined;
}
