/**
 * What one call may do with the places it is passed by `&` (§7.3; proposal 25B, rule 7), checked
 * where the call is written.
 *
 * - **No two `&` overlap,** by path or through handles that may be one (surface/flow/
 *   place-overlap.ts). A key known only when running may be any, so two elements of one container
 *   overlap.
 * - **A lent place** (an element, or a handle's value) lives in a slot its container can move or
 *   remove. While the call runs, nothing it runs may write it by another path:
 *   - no closure it is given, nor the closure it calls, writes the variable the place is rooted at
 *     (traced-values.ts): one only reading it sees the place change, as through `&` to a variable;
 *   - the callee writes no handle that may hold the place, through an argument or of its own
 *     reaching (`summaryAt`'s writes): a place behind a handle is reached by other code;
 *   - the callee reassigns no global the place is rooted at. A variable's place is reached only
 *     through the flow and the closures capturing it, checked above;
 *   - a callee lending its `&` parameter to a function parameter (lend-facts.ts) is passed no
 *     closure writing what the place is rooted at.
 * - **A place is lent only while the call runs:** never to an async call, nor to a `&` parameter
 *   its callee passes on to one.
 * - **Unseen calls are checked by their callers:** a requirement's witness, substituted per
 *   instantiation, is the copy demands' (P4a). The runtime's end check (`endLend`) catches what a
 *   rule here misses: a panic, never a write lost.
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { CheckerDiagnostic } from '../../contexts/diagnostic-about.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { FlowFunction, Place, ValueId } from '../../surface/flow/flow-ir.ts';
import { type OverlapPath, overlaps } from '../../surface/flow/place-overlap.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { Type } from '../../types/type/index.ts';
import { rootInput } from '../lifetimes/input.ts';
import type { Lifetimes } from '../lifetimes/lifetimes.ts';
import type { TypeRelations } from '../lifetimes/type-facts/relations.ts';
import { type FlowCall, isAsyncCall, type LendFacts, parameterPositions } from './lend-facts.ts';
import { isLent, placePathOf } from './place-paths.ts';
import { writtenBy } from './traced-values.ts';

/** What checking a call's lends reads. */
export interface LendReader {
  readonly checker: CheckerContext;
  readonly lifetimes: Pick<Lifetimes, 'summaryAt'>;
  readonly relations: Pick<TypeRelations, 'mayAlias'>;
  readonly factsOf: (declaration: FunctionDeclaration) => LendFacts;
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
  const lent = passed.filter(({ place }) => isLent(place));
  return [
    ...overlapDiagnostics(reader, flow, call, passed),
    ...lent.flatMap((each) => [
      ...asyncDiagnostics(reader, flow, call, each),
      ...captureDiagnostics(flow, call, each),
      ...writeDiagnostics(reader, flow, call, each),
    ]),
    ...lentToFunctionDiagnostics(reader, flow, call, passed),
  ];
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
  flow: FlowFunction,
  call: FlowCall,
  passed: readonly Passed[],
): readonly CheckerDiagnostic[] {
  const paths = passed.map(({ place }) => placePathOf(flow, place));
  const name = calleeName(flow, call);
  return passed.flatMap(({ place }, position) => {
    const path = paths[position] as OverlapPath<ValueId>;
    const earlier = paths.slice(0, position);
    if (earlier.some((other) => overlaps(other, path, apart) !== 'none')) {
      return [checkerDiagnostics.placesOverlap(place.site.span, name)];
    }
    const mayAlias = (
      first: { place: OverlapPath<ValueId> },
      second: { place: OverlapPath<ValueId> },
    ) =>
      handlesMayAlias(reader, handleOf(flow, first.place.root), handleOf(flow, second.place.root));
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
  flow: FlowFunction,
  call: FlowCall,
  { index, place }: Passed,
): readonly CheckerDiagnostic[] {
  const { span } = place.site;
  const name = calleeName(flow, call);
  if (isAsyncCall(reader.checker, flow, call)) {
    return [checkerDiagnostics.lentToAsync(span, name)];
  }
  const filled = parameterPositions(call)(index);
  if (call.op !== 'call' || filled === undefined) {
    return [];
  }
  const { function: callee } = call.call;
  return reader.factsOf(callee).passedToAsync.has(filled)
    ? [checkerDiagnostics.lentThroughAsync(span, name, parameterName(callee, filled))]
    : [];
}

/** A closure `call` is given, or calls, that may write the variable a lent place is rooted at. */
function captureDiagnostics(
  flow: FlowFunction,
  call: FlowCall,
  { place }: Passed,
): readonly CheckerDiagnostic[] {
  const root = flow.values[place.root];
  if (root?.kind !== 'variable') {
    return [];
  }
  const given = call.arguments.flatMap((argument) =>
    argument.kind === 'value' ? [argument.value] : [],
  );
  const closures = call.op === 'callValue' ? [call.callee, ...given] : given;
  return closures.some((closure) => writtenBy(flow, closure).has(place.root))
    ? [
        checkerDiagnostics.lentPlaceCaptured(
          place.site.span,
          root.entity.name.text,
          calleeName(flow, call),
        ),
      ]
    : [];
}

/**
 * A write `call`'s callee may make to what may hold a lent place: a handle that may be the one the
 * place is behind, through an argument or of its own reaching (a place behind a handle is reached
 * by other code); or the global the place is rooted at.
 */
function writeDiagnostics(
  reader: LendReader,
  flow: FlowFunction,
  call: FlowCall,
  { place }: Passed,
): readonly CheckerDiagnostic[] {
  if (call.op !== 'call' || call.call.kind !== 'function') {
    return [];
  }
  const { span } = place.site;
  const name = calleeName(flow, call);
  const summary = reader.lifetimes.summaryAt(call.call);
  const handle = place.path[0]?.part.kind === 'behind' ? handleOf(flow, place.root) : undefined;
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
            parameterName(call.call.function, root.index),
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
 * A closure `call` is given for a function parameter its callee lends one of its `&` parameters to,
 * writing what the place it is passed for that parameter is rooted at.
 */
function lentToFunctionDiagnostics(
  reader: LendReader,
  flow: FlowFunction,
  call: FlowCall,
  passed: readonly Passed[],
): readonly CheckerDiagnostic[] {
  if (call.op !== 'call') {
    return [];
  }
  const { function: callee } = call.call;
  const position = parameterPositions(call);
  const argumentFilling = (parameter: number) =>
    call.arguments.find((_, index) => position(index) === parameter);
  return reader.factsOf(callee).lentToFunctions.flatMap((lent) => {
    const reference = passed.find(({ index }) => position(index) === lent.reference);
    const given = argumentFilling(lent.function);
    if (reference === undefined || given?.kind !== 'value') {
      return [];
    }
    const writes = writtenBy(flow, given.value).has(reference.place.root);
    return writes
      ? [
          checkerDiagnostics.lentToFunction(
            reference.place.site.span,
            calleeName(flow, call),
            parameterName(callee, lent.function),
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
