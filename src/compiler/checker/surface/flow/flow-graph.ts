/** Reading the flow IR as a graph: a block's successors, the values an operation reads, and the transients a node holds. */

import { addToGroup } from '../../../../foundation/structures/collections/groups.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { argumentTaking } from '../../types/type/functions/argument-taking.ts';
import { awaitedOf } from '../../types/type/functions/futures.ts';
import type { ParameterSlot, Type } from '../../types/type/index.ts';
import type {
  Argument,
  BlockId,
  ContextFill,
  Exit,
  FlowFunction,
  Operation,
  Part,
  Place,
  ValueId,
} from './flow-ir.ts';

const transientVariables = new WeakMap<FlowFunction, readonly ValueId[]>();

/** The transients `flow` declares (§7.1): the variables its `transient` branches test. */
export function transientsOf(flow: FlowFunction): readonly ValueId[] {
  return memo(transientVariables, flow, () =>
    flow.blocks.flatMap(({ exit }) =>
      exit.kind === 'branch' && exit.test.kind === 'transient' ? [exit.test.variable] : [],
    ),
  );
}

/** The blocks `exit` goes on to. */
export function successorsOf(exit: Exit): readonly BlockId[] {
  if (exit.kind === 'goto') {
    return [exit.to];
  }
  return exit.kind === 'branch' ? exit.to : [];
}

const predecessorsOfFlows = new WeakMap<FlowFunction, ReadonlyMap<BlockId, readonly BlockId[]>>();

/** The blocks going to each block of `flow`. */
export function predecessorsOf(flow: FlowFunction): ReadonlyMap<BlockId, readonly BlockId[]> {
  return memo(predecessorsOfFlows, flow, () => {
    const found = new Map<BlockId, BlockId[]>();
    for (const [block, { exit }] of flow.blocks.entries()) {
      for (const next of successorsOf(exit)) {
        addToGroup(found, next, block);
      }
    }
    return found;
  });
}

/** The values `operation` reads: its operands, and the keys a part it reads or a place names. */
export function valuesReadBy(operation: Operation): readonly ValueId[] {
  const placeValues = ({ root, path }: Place) => [root, ...path.flatMap(({ part }) => keyOf(part))];
  const argumentValues = (each: Argument) =>
    each.kind === 'value' ? [each.value] : placeValues(each.place);
  switch (operation.op) {
    case 'compute':
    case 'unknown':
      return operation.operands;
    case 'make':
      return operation.parts;
    case 'copy':
      return [operation.from];
    case 'read':
      return [operation.from, ...keyOf(operation.part)];
    case 'write':
      return [...placeValues(operation.place), operation.value];
    case 'call':
      return [...operation.arguments.flatMap(argumentValues), ...contextValues(operation.context)];
    case 'callValue':
      return [
        operation.callee,
        ...operation.arguments.flatMap(argumentValues),
        ...contextValues(operation.context),
      ];
    case 'suspend':
      return operation.awaited;
    case 'release':
      return operation.values;
    default: {
      const unhandled: never = operation;
      return unhandled;
    }
  }
}

/** The values a call reads into its callee's context. */
function contextValues(fill: ContextFill): readonly ValueId[] {
  return fill.kind === 'spread' ? [fill.value] : fill.fields.map(({ value }) => value);
}

/** The values `operation` writes, whole or in part, by `&` or by ending them. */
export function valuesWrittenBy(operation: Operation): readonly ValueId[] {
  switch (operation.op) {
    case 'write':
      return [operation.place.root];
    case 'call':
    case 'callValue':
      return [
        operation.into,
        ...operation.arguments.flatMap((each) => (each.kind === 'place' ? [each.place.root] : [])),
      ];
    case 'release':
      return operation.values;
    default:
      return 'into' in operation ? [operation.into] : [];
  }
}

/** Whether a call giving a value of `type` gives a future: an async call's (§6.4). */
export function givesFuture(
  checker: Pick<CheckerContext, 'wellKnownType'>,
  type: Type | undefined,
): boolean {
  return type !== undefined && awaitedOf(checker, type) !== undefined;
}

/** The key `part` is read by: of a field a key of several names names, or of an element. */
function keyOf(part: Part): readonly ValueId[] {
  return part.kind === 'keyed' || part.kind === 'element' ? [part.key] : [];
}

/** Flow variables that represent the caller's storage, for declared, nested and default bodies. */
export function referenceParameters(
  flow: FlowFunction,
  parameters: readonly Pick<ParameterSlot, 'passing'>[],
): ReadonlySet<ValueId> {
  return parametersPassed(flow, parameters, ({ kind }) => kind === 'reference');
}

/** Flow variables of parameters written `esc`, whose values a caller hands over to be kept. */
export function keptParameters(
  flow: FlowFunction,
  parameters: readonly Pick<ParameterSlot, 'passing'>[],
): ReadonlySet<ValueId> {
  return parametersPassed(flow, parameters, (passing) => argumentTaking(passing) === 'kept');
}

/** Flow variables of the parameters whose passing `matches`. */
function parametersPassed(
  flow: FlowFunction,
  parameters: readonly Pick<ParameterSlot, 'passing'>[],
  matches: (passing: ParameterSlot['passing']) => boolean,
): ReadonlySet<ValueId> {
  return new Set(
    flow.parameters.filter((_, index) => {
      const passing = parameters[index]?.passing;
      return passing !== undefined && matches(passing);
    }),
  );
}
