/**
 * What one call may do with the places it is passed by `&` (§7.3; proposal 25B, rule 7), checked
 * where the call is written.
 *
 * - **No two `&` overlap,** by path or through handles that may be one (surface/flow/
 *   place-overlap.ts). A key known only when running may be any, so two elements of one container
 *   overlap.
 * - **A lent place** (an element, or a handle's value) lives in a slot its container can move or
 *   remove. While the call runs, nothing it runs may write it by another path:
 *   - no closure it is given, nor the closure it calls, writes the variable the place is rooted at,
 *     nor a handle that may be the one it is behind (closure-writes.ts); one only reading sees the
 *     place change, as through `&` to a variable;
 *   - the callee writes no handle that may hold the place, through an argument or of its own
 *     reaching (`summaryAt`'s writes), nor reassigns the global the place is rooted at;
 *   - a callee lending its `&` parameter to a function input (`summaryAt`'s `lendsToCalls`) is
 *     passed for it no closure writing what the place is rooted at or behind.
 * - **A place is lent only while the call runs:** never to an async call, nor to a `&` parameter
 *   its callee passes on to one (`summaryAt`'s `lendsToAsync`).
 * - **What is left to the runtime:** a requirement's witness and a stored function value are
 *   checked where P4a substitutes them. A write missed through an element panics at the lend's end
 *   (`endLend`); one through a handle's value lands in the handle's cell the reference is rooted at,
 *   as through `&` to a variable, so no write is lost either way.
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { CheckerDiagnostic } from '../../contexts/diagnostic-about.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { FunctionCall } from '../../surface/calls/resolved-call.ts';
import { givesFuture } from '../../surface/flow/flow-graph.ts';
import type { FlowFunction, OperationOf, Place, ValueId } from '../../surface/flow/flow-ir.ts';
import { type OverlapPath, overlaps } from '../../surface/flow/place-overlap.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { Type } from '../../types/type/index.ts';
import { isLentPlace, parameterFilledBy } from '../flow/passed-places.ts';
import { rootInput } from '../lifetimes/input.ts';
import type { Lifetimes } from '../lifetimes/lifetimes.ts';
import type { Summary } from '../lifetimes/summaries/summary.ts';
import type { TypeRelations } from '../lifetimes/type-facts/relations.ts';
import { handlesWrittenBy, writtenBy } from './closure-writes.ts';
import { placePathOf } from './place-paths.ts';

/** A call of a flow: of a function, or of a function value. */
export type FlowCall = OperationOf<'call'> | OperationOf<'callValue'>;

/** What checking a call's lends reads. */
export interface LendReader {
  readonly checker: CheckerContext;
  readonly lifetimes: Pick<Lifetimes, 'summaryAt'>;
  readonly relations: Pick<TypeRelations, 'mayAlias'>;
}

/** A place a call is passed by `&`: the argument's position and the place. */
interface Passed {
  readonly index: number;
  readonly place: Place;
}

/** The diagnostics of what `call`, in `flow`, does with the places it is passed by `&`. */
export function callLendDiagnostics(
  reader: LendReader,
  flow: FlowFunction,
  call: FlowCall,
): readonly CheckerDiagnostic[] {
  const passed = call.arguments.flatMap((argument, index): Passed[] =>
    argument.kind === 'place' ? [{ index, place: argument.place }] : [],
  );
  if (passed.length === 0) {
    return [];
  }
  const lent = passed.filter(({ place }) => isLentPlace(place));
  const callee = calleeOf(reader, flow, call);
  return [
    ...overlapDiagnostics(reader, callee, passed),
    ...lent.flatMap((each) => [
      ...asyncDiagnostics(reader, callee, each),
      ...closureDiagnostics(reader, callee, each),
      ...writeDiagnostics(reader, callee, each),
    ]),
    ...lentToCallDiagnostics(reader, callee, passed),
  ];
}

/** A call as its checks read it: where it is, its callee's name, and its summary where known. */
interface Callee {
  readonly flow: FlowFunction;
  readonly call: FlowCall;
  readonly name: string;
  readonly function: FunctionCall | undefined;
  readonly summary: Summary | undefined;
}

function calleeOf(reader: LendReader, flow: FlowFunction, call: FlowCall): Callee {
  const function_ = call.op === 'call' && call.call.kind === 'function' ? call.call : undefined;
  const summary = function_ === undefined ? undefined : reader.lifetimes.summaryAt(function_);
  return { flow, call, name: calleeName(flow, call), function: function_, summary };
}

/** How a message names `call`'s callee. */
function calleeName(flow: FlowFunction, call: FlowCall): string {
  if (call.op === 'call') {
    return call.call.function.name.text;
  }
  const callee = flow.values[call.callee];
  return callee?.kind === 'variable' ? callee.entity.name.text : 'a function value';
}

/** Two `&` arguments that overlap, the later one reported (the banner). */
function overlapDiagnostics(
  reader: LendReader,
  { flow, name }: Callee,
  passed: readonly Passed[],
): readonly CheckerDiagnostic[] {
  const paths = passed.map(({ place }) => placePathOf(flow, place));
  const mayAlias = (
    first: { place: OverlapPath<ValueId> },
    second: { place: OverlapPath<ValueId> },
  ) => handlesMayAlias(reader, handleOf(flow, first.place.root), handleOf(flow, second.place.root));
  return passed.flatMap(({ place }, position) => {
    const path = paths[position] as OverlapPath<ValueId>;
    const earlier = paths.slice(0, position);
    if (earlier.some((other) => overlaps(other, path, apart) !== 'none')) {
      return [checkerDiagnostics.placesOverlap(place.site.span, name)];
    }
    return earlier.some((other) => overlaps(other, path, mayAlias) !== 'none')
      ? [checkerDiagnostics.handlesMayAlias(place.site.span, name)]
      : [];
  });
}

/** Two handles known apart: paths alone decide. */
const apart = () => false;

/** The type of the handle a place reaching through one is rooted at (place-paths.ts). */
function handleOf(flow: FlowFunction, root: ValueId): Type | undefined {
  return flow.values[root]?.type;
}

/** The handle a lent place is behind, where it is behind one. */
function lentHandleOf(flow: FlowFunction, place: Place): Type | undefined {
  return place.path[0]?.part.kind === 'behind' ? handleOf(flow, place.root) : undefined;
}

/** Whether handles of `first` and `second` may be one; any handle of a type not known may. */
function handlesMayAlias(
  reader: LendReader,
  first: Type | undefined,
  second: Type | undefined,
): boolean {
  return first?.kind !== 'nominal' || second?.kind !== 'nominal'
    ? true
    : reader.relations.mayAlias(first, second);
}

/** A place lent to an async call, or to a `&` parameter its callee passes on to one. */
function asyncDiagnostics(
  reader: LendReader,
  { flow, call, name, function: function_, summary }: Callee,
  { index, place }: Passed,
): readonly CheckerDiagnostic[] {
  const { span } = place.site;
  if (givesFuture(reader.checker, flow.values[call.into]?.type)) {
    return [checkerDiagnostics.lentToAsync(span, name)];
  }
  const filled = parameterFilledBy(call, index);
  const passedOn = summary?.lendsToAsync.some(
    (input) => input.kind === 'parameter' && input.index === filled,
  );
  return function_ !== undefined && filled !== undefined && passedOn === true
    ? [checkerDiagnostics.lentThroughAsync(span, name, parameterName(function_.function, filled))]
    : [];
}

/** The closures a call is given, and the one it calls: the values that may be closures it runs. */
function closuresGiven({ call }: Callee): readonly ValueId[] {
  const given = call.arguments.flatMap((argument) =>
    argument.kind === 'value' ? [argument.value] : [],
  );
  return call.op === 'callValue' ? [call.callee, ...given] : given;
}

/** Whether the closure `value` may write what `place` is rooted at, or the handle it is behind. */
function closureMayWrite(
  reader: LendReader,
  flow: FlowFunction,
  { value, place }: { readonly value: ValueId; readonly place: Place },
): boolean {
  if (writtenBy(flow, value).has(place.root)) {
    return true;
  }
  const handle = lentHandleOf(flow, place);
  return (
    handle !== undefined &&
    handlesWrittenBy(flow, value, (call) => writtenHandles(reader, call)).some((written) =>
      handlesMayAlias(reader, written, handle),
    )
  );
}

/** The types of the handles `call`'s function may write the state of. */
function writtenHandles(reader: LendReader, call: FunctionCall): readonly Type[] {
  return reader.lifetimes.summaryAt(call).writes.map(({ type }) => type);
}

/** A closure `call` is given, or calls, that may write what a lent place is rooted at or behind. */
function closureDiagnostics(
  reader: LendReader,
  callee: Callee,
  { place }: Passed,
): readonly CheckerDiagnostic[] {
  const writing = closuresGiven(callee).some((value) =>
    closureMayWrite(reader, callee.flow, { value, place }),
  );
  return writing ? [checkerDiagnostics.lentPlaceWritten(place.site.span, callee.name)] : [];
}

/**
 * A write `call`'s callee may make to what may hold a lent place: a handle that may be the one the
 * place is behind, through an argument or of its own reaching; or the global the place is rooted at.
 */
function writeDiagnostics(
  reader: LendReader,
  { flow, name, function: function_, summary }: Callee,
  { place }: Passed,
): readonly CheckerDiagnostic[] {
  if (function_ === undefined || summary === undefined) {
    return [];
  }
  const { span } = place.site;
  const handle = lentHandleOf(flow, place);
  const write =
    handle === undefined
      ? undefined
      : summary.writes.find((each) => handlesMayAlias(reader, each.type, handle));
  if (write !== undefined) {
    const root = rootInput(write.input);
    return [
      root.kind === 'parameter'
        ? checkerDiagnostics.lentRootWritten(
            span,
            name,
            parameterName(function_.function, root.index),
          )
        : checkerDiagnostics.lentRootReached(
            span,
            name,
            `the state of a '${typeText(write.type)}'`,
          ),
    ];
  }
  const global = flow.values[place.root];
  const writesGlobal =
    global?.kind === 'global' &&
    summary.reassigns.some((input) => input.kind === 'global' && input.entity === global.entity);
  return writesGlobal
    ? [checkerDiagnostics.lentRootReached(span, name, `'${global.entity.name.text}'`)]
    : [];
}

/**
 * A closure a call gives for a function input its callee lends one of its `&` parameters' places
 * to (`lendsToCalls`), that may write what the place it is passed for that parameter is rooted at
 * or behind.
 */
function lentToCallDiagnostics(
  reader: LendReader,
  { flow, call, name, function: function_, summary }: Callee,
  passed: readonly Passed[],
): readonly CheckerDiagnostic[] {
  if (function_ === undefined || summary === undefined) {
    return [];
  }
  const fillingOf = (parameter: number) =>
    call.arguments.findIndex((_, index) => parameterFilledBy(call, index) === parameter);
  return summary.lendsToCalls.flatMap(({ place, call: invoked }) => {
    if (place.kind !== 'parameter' || invoked.kind !== 'parameter') {
      return [];
    }
    const reference = passed.find(({ index }) => index === fillingOf(place.index));
    const given = call.arguments[fillingOf(invoked.index)];
    if (reference === undefined || given?.kind !== 'value') {
      return [];
    }
    return closureMayWrite(reader, flow, { value: given.value, place: reference.place })
      ? [
          checkerDiagnostics.lentToFunction(
            reference.place.site.span,
            name,
            parameterName(function_.function, invoked.index),
          ),
        ]
      : [];
  });
}

/** How a message names `declaration`'s parameter at `position`. */
function parameterName(declaration: FunctionDeclaration, position: number): string {
  const parameter = declaration.parameters[position];
  const name = parameter?.kind === 'Parameter' ? parameter.name?.text : undefined;
  return name ?? `parameter ${position + 1}`;
}
