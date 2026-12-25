/**
 * Where the value a flow operation gives comes from, one step back (proposal 25B, rule 2): the one
 * answer the `nodes` grain's reads of state (analysis/grains/nodes.ts), the copy demands' read-out-of
 * (copies/flow-values.ts) and their blame (copies/blame.ts) take, so a way one value comes from
 * another is written once and each reader only asks its own question of it.
 *
 * - **A copy** is the value it copies; **a part read** is read out of its whole, a handle's state
 *   among them; **a value made** holds its parts where they are inside its own node
 *   (`holdsPartsInside`), a collection's items being nodes of their own.
 * - **A call's result** relates to each input its summary lists, its own and its items' alike, at
 *   the argument filling the parameter the input is read out of; **unseen** where a function's
 *   summary isn't known. A requirement's call, its function known per instance, lists none. A
 *   handle given reaching an argument's own value keeps it in its state (`keptInResultState`).
 * - **What a future gives** relates as what its async calls' summaries say it settles with
 *   (`Summary.gives`), as a call's result does: awaited or not, one value from one call; a part
 *   read out of a future of a function value nobody names.
 * - **What a function value's call gives** relates as the function it runs says, where the reader
 *   knows it (`valueCalled`): a closure the flow made, a function named as a value. A result a
 *   callee got by calling a function it was given names the value passed for it (`invoked`).
 * - **An item a cursor's call gives** comes from what its `iterate` was given, where the reader
 *   knows the cursor's `iterate` (`cursorOf`).
 *
 * - **A walk back** over these steps to what each source names (`stepBack`), its reader choosing
 *   which kinds it steps through (`BackSteps`): a copy always, each other kind by its question;
 *   over every write of a value at any depth, ../analysis/state/flow-writes.ts.
 *
 * Rejected: noting on each pair of the reach state the operation that added it, for blame to read
 * back. A middle temporary's rows go when it dies, long before the copy it blames, so an origin
 * would have to carry its premise's origins, which a loop makes anew each pass: the fixpoint would
 * either not settle or, kept out of it, lose sites.
 */

import type { FunctionCall } from '../../../surface/calls/resolved-call.ts';
import type {
  FlowFunction,
  Operation,
  OperationOf,
  Part,
  ValueId,
} from '../../../surface/flow/flow-ir.ts';
import { isBehindPart } from '../../flow/behind-parts.ts';
import { futuresOf } from '../../flow/given-values.ts';
import { parameterFilledBy } from '../../flow/passed-places.ts';
import { type Input, isBehind } from '../input.ts';
import type { Summary } from './summary.ts';
import type { GivenValue, ResultRelation } from './summary-items.ts';

/** Where an operation's value comes from, one step back (the banner). */
export type ValueSource =
  | { readonly kind: 'copy'; readonly from: ValueId }
  | { readonly kind: 'part'; readonly from: ValueId; readonly part: Part }
  | { readonly kind: 'made'; readonly from: ValueId }
  | ({ readonly kind: 'result' } & ResultSource)
  | { readonly kind: 'unseen' }
  | { readonly kind: 'iterated'; readonly from: ValueId };

/** How a call's result relates to one input its summary lists, and where the call passes it. */
export interface ResultSource extends ResultRelation {
  /** The parameter the input is read out of at its base; none for a cell's, a witness's. */
  readonly parameter: number | undefined;
  /** What the call passes for `parameter`; none where it leaves the parameter out. */
  readonly argument: ValueId | undefined;
  /** Whether the input lies behind a handle (`isBehind`). */
  readonly behind: boolean;
  /** Whether the relation is of what the result holds behind its node (`GivenValue.items`). */
  readonly items: boolean;
  /**
   * The function value the call passes for the function parameter whose call gave the result
   * (the input an invocation's); none for any other input.
   */
  readonly invoked: ValueId | undefined;
}

/** What `sourcesOf` reads beside the operation. */
interface SourceReading {
  /** The flow the operation is of. */
  readonly flow: FlowFunction;
  /** A function's call's summary, where known. */
  readonly summaryOf: (call: FunctionCall) => Summary | undefined;
  /** The `iterate` call the cursor `callee` came from, where the reader knows it. */
  readonly cursorOf?: (callee: ValueId) => Operation | undefined;
  /** What calling the function value `callee` does, where the reader knows the function it runs. */
  readonly valueCalled?: (callee: ValueId) => Summary | undefined;
}

/** What a `make` makes. */
type Made = OperationOf<'make'>['made'];

/**
 * Whether a value made as `made` holds its parts inside its own node: no collection, whose items
 * are nodes of their own.
 */
export function holdsPartsInside(
  made: Made,
): made is Exclude<Made, { readonly kind: 'array' | 'map' }> {
  return made.kind !== 'array' && made.kind !== 'map';
}

/** Where the value `operation` gives comes from (the banner). */
export function sourcesOf(operation: Operation, reading: SourceReading): readonly ValueSource[] {
  switch (operation.op) {
    case 'copy':
      return [{ kind: 'copy', from: operation.from }];
    case 'read':
      return readSources(operation, reading);
    case 'make':
      return holdsPartsInside(operation.made)
        ? operation.parts.map((from) => ({ kind: 'made', from }))
        : [];
    case 'call':
      return resultSources(operation, reading);
    case 'callValue': {
      const cursor = reading.cursorOf?.(operation.callee);
      const [iterated] = cursor?.op === 'call' && cursor.role === 'iterate' ? cursor.arguments : [];
      if (iterated?.kind === 'value') {
        return [{ kind: 'iterated', from: iterated.value }];
      }
      const summary = reading.valueCalled?.(operation.callee);
      return summary === undefined ? [] : relatedSources(operation, summary.result);
    }
    default:
      return [];
  }
}

/** Where a part read comes from: what a future gives, as its calls give it, or its whole. */
function readSources(read: OperationOf<'read'>, reading: SourceReading): readonly ValueSource[] {
  const calls = read.part.kind === 'given' ? futuresOf(reading.flow).get(read.from) : undefined;
  const named = calls?.filter((call) => call.op === 'call');
  return named === undefined || named.length === 0 || named.length < (calls?.length ?? 0)
    ? [{ kind: 'part', from: read.from, part: read.part }]
    : named.flatMap((call) => resultSources(call, reading, 'gives'));
}

/**
 * How a call's result, or what its future settles with (`gives`), relates to its inputs, its items'
 * relations among them (the banner).
 */
function resultSources(
  call: OperationOf<'call'>,
  reading: SourceReading,
  given: 'result' | 'gives' = 'result',
): readonly ValueSource[] {
  if (call.call.kind !== 'function') {
    return [];
  }
  const summary = reading.summaryOf(call.call);
  return summary === undefined ? [{ kind: 'unseen' }] : relatedSources(call, summary[given]);
}

/** How what `call` gives relates to its inputs as `result` says, its items' relations among them. */
function relatedSources(
  call: OperationOf<'call'> | OperationOf<'callValue'>,
  result: GivenValue,
): readonly ValueSource[] {
  const sourced = (items: boolean) => (relation: ResultRelation) => {
    const { input } = relation;
    const parameter = rootParameterOf(input);
    const invoked =
      input.kind === 'invocation' && input.of.kind === 'parameter' ? input.of : undefined;
    return {
      kind: 'result' as const,
      ...relation,
      parameter,
      argument: parameter === undefined ? undefined : argumentFilling(call, parameter),
      behind: isBehind(input),
      items,
      invoked: invoked === undefined ? undefined : argumentFilling(call, invoked.index),
    };
  };
  return [
    ...result.relations.map(sourced(false)),
    ...(result.items?.relations ?? []).map(sourced(true)),
  ];
}

/** Which of a value's sources a walk back steps through (`stepBack`); a copy's always. */
export interface BackSteps {
  readonly part: boolean;
  readonly made: boolean;
  readonly iterated: boolean;
  /** Whether a call's result steps back to the argument `source` passes. */
  readonly result: (source: ResultSource) => boolean;
}

/** The value `source` steps back to, as `steps` says (the banner). */
export function stepBack(source: ValueSource, steps: BackSteps): readonly ValueId[] {
  switch (source.kind) {
    case 'copy':
      return [source.from];
    case 'part':
    case 'made':
    case 'iterated':
      return steps[source.kind] ? [source.from] : [];
    case 'result':
      return source.argument !== undefined && steps.result(source) ? [source.argument] : [];
    default:
      return [];
  }
}

/**
 * How a call's result stands to the argument `source` passes, each meaning named once for the
 * readers asking it (the banner's "each reader only asks its own question"):
 *
 * - `holdsArgument`: the result holds the argument's own value inside (`[r]` of `wrap(r)`).
 * - `isPartOfArgument`: the result is the argument, a part of it, or something it reaches
 *   (`x` of `id(x)`, `s.xs` of a getter, `rows[0]`): never said which.
 * - `isReadOutOfArgument`: the argument still holds the result, as its own value or a part.
 * - `sharesArgumentNode`: the result and the argument's own value hold one node between them.
 */
export function holdsArgument(source: ResultSource): boolean {
  return source.input.kind === 'parameter' && source.relation === 'reaches';
}

export function isPartOfArgument(source: ResultSource): boolean {
  return (
    source.input.kind === 'parameter' &&
    !source.items &&
    (source.relation === 'reachedBy' || source.relation === 'aliases')
  );
}

export function isReadOutOfArgument(source: ResultSource): boolean {
  return !source.items && source.relation !== 'movedFrom';
}

export function sharesArgumentNode(source: ResultSource): boolean {
  return (
    !(source.items || source.behind) &&
    source.relation !== 'movedFrom' &&
    source.relation !== 'shares' &&
    isOwnInput(source)
  );
}

/**
 * Whether a call's result, a handle when `handleResult` says so, keeps the argument `source` passes
 * in its state: it reaches that argument's own value, not only sharing with it as a `clone`'s does.
 */
export function keptInResultState(source: ResultSource, handleResult: boolean): boolean {
  return handleResult && source.relation === 'reaches' && !source.items && isOwnInput(source);
}

/** Whether `source` relates an input the result holds or reaches the parts inside of: no handle's. */
export function isOwnInput(source: ResultSource): boolean {
  return ownParameterOf(source.input) !== undefined;
}

/** The parameter whose own value `input` is, or a part inside its value, never behind a handle. */
export function ownParameterOf(input: Input): number | undefined {
  if (input.kind === 'parameter') {
    return input.index;
  }
  if (input.kind !== 'path' || isBehindPart(input.part)) {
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

/** What `call` passes for its parameter at `index`: the value, where it passes one. */
function argumentFilling(
  call: OperationOf<'call'> | OperationOf<'callValue'>,
  index: number,
): ValueId | undefined {
  const position = call.arguments.findIndex((_, each) => parameterFilledBy(call, each) === index);
  const argument = call.arguments[position];
  return argument?.kind === 'value' ? argument.value : undefined;
}
