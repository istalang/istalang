/**
 * The keeps of a flow (proposal 25B, rule 2): an operation putting a value read out of a variable
 * at its name into a holder, which then holds it beside the variable while the variable lives on.
 * The demands read them for a value kept twice in one holder (kept-twice/index.ts) and for the holders a
 * value was handed to (events.ts).
 *
 * - **Into what:** a call whose summary keeps the argument in another argument's value keeps it in
 *   that argument's root, or behind its handles, state the flow doesn't own (`kept`); a write keeps
 *   it in its place's root, or behind a handle; a value made of parts keeps its parts in itself, a
 *   handle in its state, and so does a call giving a handle that keeps its arguments there, or a
 *   future settling with one, read out of it.
 * - **A call of a function value** keeps as the closure it calls does, where the flow made it and
 *   names it once (`CopyFlow.valueCallOf`): in the places it is passed by `&`, and in the
 *   variables the closure captured. One nobody knows keeps what it takes `esc`, its type's claim,
 *   in any place it is passed by `&`: where else, nobody sees.
 * - A value from `clone` is a holder of its own, so keeping one keeps no second holder.
 * - **A call's result holding an argument** (`[r]` of `wrap(r)`) is no keep of these: blame and
 *   the grain read it off `sourcesOf` themselves. A value kept twice reads it here
 *   (`heldInResult`), the result being one more holder a value is put in; a result that is its
 *   argument or a part of it (`x` of `id(x)`) is named as one (kept-twice/names.ts).
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { Operation, OperationOf, Place, ValueId } from '../../surface/flow/flow-ir.ts';
import type { FlowPosition } from '../../surface/flow/uses.ts';
import { isHandleType } from '../../types/properties/handles.ts';
import { isBehindPart } from '../flow/behind-parts.ts';
import { parameterFilledBy } from '../flow/passed-places.ts';
import { type Input, isBehind, rootInput, sameInput } from '../lifetimes/input.ts';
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
import { argumentRoot, rootOf } from './flow-values.ts';
import { holdsArgument } from './result-arguments.ts';

/** What reading a flow's keeps takes: the flow, and what its calls do. */
export interface CopyReading {
  readonly copy: CopyFlow;
  readonly summaryAt: SummaryAt;
}

/** What a keep keeps a value in: a value of the flow, state, or the value an operation made. */
export type KeptIn =
  | { readonly kind: 'value'; readonly value: ValueId }
  | { readonly kind: 'kept'; readonly root: ValueId | undefined }
  | { readonly kind: 'made'; readonly into: ValueId };

/** A value an operation puts into a holder, read out of a variable or not. */
export interface KeptValue {
  readonly into: KeptIn;
  readonly value: ValueId;
  /**
   * Where a second keep of it is reported, where no expression of the flow gives the value: a
   * value a closure captured, kept by the call running the closure.
   */
  readonly at?: NodeOf<string>;
  /** Whether it is the items `value`, a collection spread, holds that are put in, not `value`. */
  readonly spread?: true;
}

/**
 * The arguments the value `operation` gives holds inside, as its own value or its items: each the
 * argument's own value, not a part read out of it (`xs.filter(…)` holds items of `xs`, values of
 * their own); none a `clone`'s, which only shares.
 */
export function heldInResult(
  { copy, summaryAt }: CopyReading,
  operation: Operation,
): readonly KeptValue[] {
  if (operation.op !== 'call') {
    return [];
  }
  const into: KeptIn = { kind: 'value', value: operation.into };
  return sourcesOf(operation, { flow: copy.flow, summaryOf: summaryAt }).flatMap((source) =>
    source.kind === 'result' && source.argument !== undefined && holdsArgument(source)
      ? [{ value: source.argument, into }]
      : [],
  );
}

/** Every value `operation` puts into a holder (the banner's "into what"). */
export function keptValuesOf(
  { copy, summaryAt }: CopyReading,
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
      const spreads = made.kind === 'array' || made.kind === 'map' ? made.spreads : [];
      return parts.map((value, index) =>
        spreads.includes(index) ? { value, into: keptIn, spread: true } : { value, into: keptIn },
      );
    }
    case 'write':
      return [{ value: operation.value, into: placeHolder(operation.place) }];
    case 'call':
      return [...callKeeps(copy, summaryAt, operation), ...resultKeeps(copy, summaryAt, operation)];
    case 'callValue':
      return valueCallKeeps(copy, operation);
    case 'read':
      return resultKeeps(copy, summaryAt, operation);
    default:
      return [];
  }
}

/** A call with arguments: of a function by name, or of a function value. */
type Calling = OperationOf<'call'> | OperationOf<'callValue'>;

/** What a call keeps of its arguments, as its callee's summary says, each holder once. */
function callKeeps(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  call: OperationOf<'call'>,
): readonly KeptValue[] {
  const summary = call.call.kind === 'function' ? summaryAt(call.call) : undefined;
  return summary === undefined
    ? []
    : keptAs(call, { summary, rootOf: (input) => argumentRootOf(copy, call, input) });
}

/** What a call of a function value keeps of its arguments (the banner). */
function valueCallKeeps(copy: CopyFlow, call: OperationOf<'callValue'>): readonly KeptValue[] {
  const closure = copy.valueCallOf(call);
  if (closure !== undefined) {
    const { summary, captured } = closure;
    const reading = {
      summary,
      rootOf: (input: Input) =>
        argumentRootOf(copy, call, input) ?? capturedRootOf(copy, captured, input),
    };
    // What it keeps of a value it captured it keeps as what it is passed: in the same holders.
    const ofCaptures = captured.flatMap((value, index) =>
      holdersKeptIn(call, { ...reading, kept: (to) => ownCaptureOf(to) === index }).map((into) => ({
        value,
        into,
        at: call.site,
      })),
    );
    return [...keptAs(call, reading), ...ofCaptures];
  }
  const callee = copy.flow.values[call.callee]?.type;
  const places = call.arguments.flatMap((each) => (each.kind === 'place' ? [each.place] : []));
  return call.arguments.flatMap((argument, position) => {
    const passing = callee?.kind === 'function' ? callee.parameters[position]?.passing : undefined;
    return argument.kind === 'value' && passing?.kind === 'value' && passing.esc
      ? places.map((place) => ({ value: argument.value, into: placeHolder(place) }))
      : [];
  });
}

/** What `call` keeps of its arguments as `summary` says, each in the holders `rootOf` finds. */
function keptAs(
  call: Calling,
  reading: { readonly summary: Summary; readonly rootOf: RootOf },
): readonly KeptValue[] {
  return call.arguments.flatMap((argument, position) => {
    const parameter = parameterFilledBy(call, position);
    if (
      argument.kind !== 'value' ||
      parameter === undefined ||
      !keepsParameter(reading.summary, parameter)
    ) {
      return [];
    }
    const kept = (to: Input) => ownParameterOf(to) === parameter;
    return holdersKeptIn(call, { ...reading, kept, parameter }).map((into) => ({
      value: argument.value,
      into,
    }));
  });
}

/** The value of the caller's flow at the base of an input of its callee, where it names one. */
type RootOf = (input: Input) => ValueId | undefined;

/** What `call` passes for the parameter `input` is read out of, at its base. */
function argumentRootOf(copy: CopyFlow, call: Calling, input: Input): ValueId | undefined {
  const parameter = rootParameterOf(input);
  return parameter === undefined ? undefined : argumentRoot(copy, call, parameter);
}

/** The variable a closure captured that `input`, its capture or the cell of one, is read out of. */
function capturedRootOf(
  copy: CopyFlow,
  captured: readonly ValueId[],
  input: Input,
): ValueId | undefined {
  const root = rootInput(input);
  const value = root.kind === 'capture' || root.kind === 'cell' ? captured[root.index] : undefined;
  return value === undefined ? undefined : rootOf(copy, value);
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

/** The capture whose own value `input` is, or a part inside its value, never behind a handle. */
function ownCaptureOf(input: Input): number | undefined {
  if (input.kind === 'capture') {
    return input.index;
  }
  return input.kind === 'path' && !isBehind(input) ? ownCaptureOf(input.of) : undefined;
}

/**
 * The holders `call` keeps a value in, as `summary`'s effects whose kept input `kept` accepts say:
 * each once, since a summary keeps a value in a holder and in its parts alike; never the value's
 * own input (`parameter`, where it is one), which is no holder beside it.
 */
function holdersKeptIn(
  call: Calling,
  {
    summary,
    kept,
    parameter,
    rootOf: rootIn,
  }: {
    readonly summary: Summary;
    readonly kept: (to: Input) => boolean;
    readonly parameter?: number;
    readonly rootOf: RootOf;
  },
): readonly KeptIn[] {
  const into = new Map<string, KeptIn>();
  const effects = summary.effects.filter(
    ({ to, from, inside }) =>
      kept(to) &&
      !inside &&
      (parameter === undefined || rootParameterOf(from) !== parameter) &&
      !sameInput(rootInput(from), rootInput(to)),
  );
  for (const { from } of effects) {
    const parameterRoot = rootParameterOf(from);
    const root = rootIn(from);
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
function isPlacePassedBehind(call: Calling, index: number): boolean {
  return call.arguments.some(
    (argument, position) =>
      argument.kind === 'place' &&
      parameterFilledBy(call, position) === index &&
      isBehindPlace(argument.place),
  );
}

/** The holder a value put into `place` is kept in: its root, or state where it lies behind a handle. */
function placeHolder(place: Place): KeptIn {
  return isBehindPlace(place)
    ? { kind: 'kept', root: place.root }
    : { kind: 'value', value: place.root };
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
        keptValuesOf({ copy, summaryAt }, operation).map((kept) => ({
          ...kept,
          position: { block, index },
        })),
      ),
    ),
  );
}
