/**
 * The keeps of a flow (proposal 25B, rule 2): an operation putting a value read out of a variable
 * at its name into a holder, which then holds it beside the variable while the variable lives on.
 * The demands read them for a value kept twice in one holder (kept-twice.ts) and for the holders a
 * value was handed to (events.ts).
 *
 * - **Into what:** a call whose summary keeps the argument in another argument's value keeps it in
 *   that argument's root, or behind its handles, state the flow doesn't own (`kept`); a write keeps
 *   it in its place's root, or behind a handle; a value made of parts keeps its parts in itself.
 * - A value from `clone` is a holder of its own, so keeping one keeps no second holder.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { Operation, OperationOf, Place, ValueId } from '../../surface/flow/flow-ir.ts';
import type { FlowPosition } from '../../surface/flow/uses.ts';
import { parameterFilledBy } from '../flow/passed-places.ts';
import type { Input } from '../lifetimes/input.ts';
import type { Summary } from '../lifetimes/summaries/summary.ts';
import { keepsParameter } from '../words/kept.ts';
import type { SummaryAt } from './blame.ts';
import type { CopyFlow } from './flow-facts.ts';
import { argumentRoot, ownParameterOf, rootParameterOf } from './flow-values.ts';

/** What a keep keeps a value in: a value of the flow, state, or the value an operation made. */
export type KeptIn =
  | { readonly kind: 'value'; readonly value: ValueId }
  | { readonly kind: 'kept'; readonly root: ValueId | undefined }
  | { readonly kind: 'made'; readonly into: ValueId };

/** A keep: what it keeps in, the variable whose value it keeps, and the use it keeps. */
export interface Keep {
  readonly into: KeptIn;
  readonly variable: ValueId;
  readonly value: ValueId;
  readonly site: NodeOf<string>;
}

/** A value an operation puts into a holder, read out of a variable or not. */
interface KeptValue {
  readonly into: KeptIn;
  readonly value: ValueId;
}

/** The keeps `operation` makes (the banner). */
export function keepsOf(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  operation: Operation,
): readonly Keep[] {
  return keptValuesOf(copy, summaryAt, operation).flatMap(({ value, into }) => {
    const variable = copy.sourceOf(value);
    const site = copy.siteOf(value);
    return variable === undefined || site === undefined || copy.fromClone(value)
      ? []
      : [{ into, variable, value, site }];
  });
}

/** Every value `operation` puts into a holder (the banner's "into what"). */
export function keptValuesOf(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  operation: Operation,
): readonly KeptValue[] {
  switch (operation.op) {
    case 'make':
      return operation.made.kind === 'closure' || operation.made.kind === 'function'
        ? []
        : operation.parts.map((value) => ({ value, into: { kind: 'made', into: operation.into } }));
    case 'write': {
      const { place, value } = operation;
      return [
        {
          value,
          into: isBehindPlace(place)
            ? { kind: 'kept', root: place.root }
            : { kind: 'value', value: place.root },
        },
      ];
    }
    case 'call':
      return callKeeps(copy, summaryAt, operation);
    default:
      return [];
  }
}

/** What a call keeps of its arguments, as its callee's summary says, each holder once. */
function callKeeps(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  call: OperationOf<'call'>,
): readonly KeptValue[] {
  const summary = call.call.kind === 'function' ? summaryAt(call.call) : undefined;
  if (summary === undefined) {
    return [];
  }
  return call.arguments.flatMap((argument, position) => {
    const parameter = parameterFilledBy(call, position);
    if (
      argument.kind !== 'value' ||
      parameter === undefined ||
      !keepsParameter(summary, parameter)
    ) {
      return [];
    }
    return holdersKeptIn(copy, call, { summary, parameter }).map((into) => ({
      value: argument.value,
      into,
    }));
  });
}

/**
 * The holders `call` keeps what it passes for `parameter` in, as `summary` says: each once, since
 * a summary keeps a value in a holder and in its parts alike.
 */
function holdersKeptIn(
  copy: CopyFlow,
  call: OperationOf<'call'>,
  { summary, parameter }: { readonly summary: Summary; readonly parameter: number },
): readonly KeptIn[] {
  const into = new Map<string, KeptIn>();
  const effects = summary.effects.filter(({ to }) => ownParameterOf(to) === parameter);
  for (const { from } of effects) {
    const parameterRoot = rootParameterOf(from);
    const root = parameterRoot === undefined ? undefined : argumentRoot(copy, call, parameterRoot);
    const key = String(root);
    // Behind a handle of the root is state the flow doesn't own, whatever else the root keeps; so
    // is a place passed by `&` lying behind one.
    if (
      isBehind(from) ||
      root === undefined ||
      (parameterRoot !== undefined && isPlacePassedBehind(call, parameterRoot))
    ) {
      into.set(key, { kind: 'kept', root });
    } else if (!into.has(key)) {
      into.set(key, { kind: 'value', value: root });
    }
  }
  return [...into.values()];
}

/** Whether `call` passes for its parameter at `index` a place lying behind a handle. */
function isPlacePassedBehind(call: OperationOf<'call'>, index: number): boolean {
  return call.arguments.some(
    (argument, position) =>
      argument.kind === 'place' &&
      parameterFilledBy(call, position) === index &&
      isBehindPlace(argument.place),
  );
}

/** Whether `place` lies behind a handle (or what a future gives), state the flow doesn't own. */
function isBehindPlace(place: Place): boolean {
  return place.path.some(({ part }) => part.kind === 'behind' || part.kind === 'given');
}

/** Whether `input` lies behind a handle: a handle's state, which the flow doesn't own. */
export function isBehind(input: Input): boolean {
  return (
    input.kind === 'path' &&
    (input.part.kind === 'behind' || input.part.kind === 'given' || isBehind(input.of))
  );
}

/** Every value the flow's operations keep, with where, once per flow. */
const keptByPosition = new WeakMap<CopyFlow, readonly (KeptValue & { position: FlowPosition })[]>();

export function keepsByPosition(copy: CopyFlow, summaryAt: SummaryAt) {
  return memo(keptByPosition, copy, () =>
    copy.flow.blocks.flatMap(({ operations }, block) =>
      operations.flatMap((operation, index) =>
        keptValuesOf(copy, summaryAt, operation).map((kept) => ({
          ...kept,
          position: { block, index },
        })),
      ),
    ),
  );
}
