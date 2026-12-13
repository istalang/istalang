/**
 * How the copy demands follow values through a flow and a callee's summary: what a value is read
 * out of at its base, what a call passes for a parameter, and which parameter an input of a summary
 * is or is read out of, and what made a value. Blame (blame.ts), keeps (kept-twice.ts) and events
 * (events.ts) read calls alike through these.
 */

import type { Operation, OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';
import { parameterFilledBy } from '../flow/passed-places.ts';
import { partReadKindOf } from '../lifetimes/analysis/state/paths.ts';
import type { Input } from '../lifetimes/input.ts';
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
 * temporary's producer; none for a variable written more than once.
 */
export function originOf(copy: CopyFlow, value: ValueId): Operation | undefined {
  const writes = copy.writersOf(value);
  const [written] = writes.length === 1 ? writes : [];
  const producer =
    copy.flow.values[value]?.kind === 'variable' ? written?.operation : copy.producerOf(value);
  return producer?.op === 'copy' ? originOf(copy, producer.from) : producer;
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

/**
 * The parameter whose own node `input` stands for: the parameter, or a part read inside its value
 * at the `nodes` grain, never an item of an unbounded node, a node of its own.
 */
export function ownNodeParameterOf(input: Input): number | undefined {
  if (input.kind === 'parameter') {
    return input.index;
  }
  return input.kind === 'path' && partReadKindOf(input.part, 'nodes') === 'part'
    ? ownNodeParameterOf(input.of)
    : undefined;
}
