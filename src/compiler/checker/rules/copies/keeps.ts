/**
 * The keeps of a flow (proposal 25B, rule 2): an operation putting a value read out of a variable
 * at its name into a holder, which then holds it beside the variable while the variable lives on;
 * and with a value, each variable's it holds inside (`heldInside`), a value made of one or a call's
 * result holding one: the holder keeps those through it.
 * The demands read them for a value kept twice in one holder (kept-twice.ts) and for the holders a
 * value was handed to (events.ts).
 *
 * - **Into what:** a call whose summary keeps the argument in another argument's value keeps it in
 *   that argument's root, or behind its handles, state the flow doesn't own (`kept`); a write keeps
 *   it in its place's root, or behind a handle; a value made of parts keeps its parts in itself, a
 *   handle in its state, and so does a call giving a handle that keeps its arguments there, or a
 *   future settling with one, read out of it.
 * - A value from `clone` is a holder of its own, so keeping one keeps no second holder.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { Operation, OperationOf, Place, ValueId } from '../../surface/flow/flow-ir.ts';
import type { FlowPosition } from '../../surface/flow/uses.ts';
import { isHandleType } from '../../types/properties/handles.ts';
import { isBehindPart } from '../flow/behind-parts.ts';
import { parameterFilledBy } from '../flow/passed-places.ts';
import { isBehind } from '../lifetimes/input.ts';
import type { Summary } from '../lifetimes/summaries/summary.ts';
import {
  keptInResultState,
  ownParameterOf,
  rootParameterOf,
  sourcesOf,
} from '../lifetimes/summaries/value-sources.ts';
import { keepsParameter } from '../words/kept.ts';
import type { SummaryAt } from './blame.ts';
import type { CopyFlow } from './flow-facts.ts';
import { argumentRoot, heldInside } from './flow-values.ts';

/** What a keep keeps a value in: a value of the flow, state, or the value an operation made. */
export type KeptIn =
  | { readonly kind: 'value'; readonly value: ValueId }
  | { readonly kind: 'kept'; readonly root: ValueId | undefined }
  | { readonly kind: 'made'; readonly into: ValueId };

/** A keep: what it keeps in, the variable whose value it keeps, and the use keeping it there. */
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
    const site = copy.siteOf(value);
    // No keep of a value in itself: a collection built in steps is a part of its own next step,
    // and a call may keep what it was given in that same argument.
    const itself =
      into.kind !== 'kept' && (into.kind === 'made' ? into.into : into.value) === value;
    return site === undefined || itself
      ? []
      : variablesHeldIn(copy, summaryAt, { value, at: operation }).map((variable) => ({
          into,
          variable,
          value,
          site,
        }));
  });
}

/**
 * The variables whose values `value` holds where `at` runs: the one it is read out of at its name,
 * and those it holds inside; only those that may hold a node, none past a `clone` (`heldInside`),
 * and none written since the value was read out of it (`holdsSince`).
 */
export function variablesHeldIn(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  { value, at }: { readonly value: ValueId; readonly at: Operation },
): readonly ValueId[] {
  const held = heldInside(copy, summaryAt, value, (variable, read) =>
    holdsSince(copy, variable, { read, at }),
  );
  return [...held].filter(
    (each) => copy.flow.values[each]?.kind === 'variable' && copy.mayHoldNodes(each),
  );
}

/**
 * Whether `variable` still holds, where `at` runs, the value `read` copied out of it: it is
 * written once, a loop's write among them, which forgets its keeps each pass (kept-twice.ts); or
 * the two stand in one block with no write of it between. Several writes with the read elsewhere,
 * as the passes of a field loop reading its variable for a value made after them, is another
 * value each read.
 */
function holdsSince(
  copy: CopyFlow,
  variable: ValueId,
  { read, at }: { readonly read: Operation; readonly at: Operation },
): boolean {
  const writes = copy.writersOf(variable);
  if (writes.length <= 1) {
    return true;
  }
  const from = copy.positionOf(read);
  const to = copy.positionOf(at);
  return (
    from !== undefined &&
    to !== undefined &&
    from.block === to.block &&
    !writes.some(
      ({ at: written }) =>
        written.block === from.block && written.index > from.index && written.index < to.index,
    )
  );
}

/** Every value `operation` puts into a holder (the banner's "into what"). */
export function keptValuesOf(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  operation: Operation,
): readonly KeptValue[] {
  switch (operation.op) {
    case 'make': {
      const { made, parts, into } = operation;
      if (made.kind === 'closure' || made.kind === 'function') {
        return [];
      }
      const keptIn: KeptIn =
        made.kind === 'handle' ? { kind: 'kept', root: into } : { kind: 'made', into };
      return parts.map((value) => ({ value, into: keptIn }));
    }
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
      return [...callKeeps(copy, summaryAt, operation), ...resultKeeps(copy, summaryAt, operation)];
    case 'read':
      return resultKeeps(copy, summaryAt, operation);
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
 * The arguments a call keeps in the state of the handle it gives, as its result or as what its
 * future settles with, read out of it (`keptInResultState`).
 */
function resultKeeps(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  giving: OperationOf<'call'> | OperationOf<'read'>,
): readonly KeptValue[] {
  const type = copy.flow.values[giving.into]?.type;
  const handle = type !== undefined && isHandleType(type);
  return sourcesOf(giving, { flow: copy.flow, summaryOf: summaryAt }).flatMap((source) =>
    source.kind === 'result' && keptInResultState(source, handle) && source.argument !== undefined
      ? [{ value: source.argument, into: { kind: 'kept', root: giving.into } }]
      : [],
  );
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
  return place.path.some(({ part }) => isBehindPart(part));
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
