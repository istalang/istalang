/**
 * Where what a value of the flow holds came from by `clone` at the `nodes` grain (proposal 25B, rule
 * 2; ../state/flow-state/cloned-from.ts), recorded after each operation for the copy demands' clone partners
 * (../copy-openings.ts).
 *
 * - **A `clone`'s value** shares its nodes with what it was cloned from and each variable holding
 *   that node there, holders the relations don't name as such, since the clone holds no part of
 *   it (rule 4); and with what that came from by `clone`, one more `clone` away. At the source's
 *   last use lowering hands the node on instead, which the copy demands judge.
 * - **What came to hold one** has its record too: a copy, a part or item read out of it (not
 *   behind a handle), a call's result its summary relates to it, a place it is written into, a
 *   part of a struct or tuple made of it. What holds only its items (an array or a `Map` made of
 *   them, a call's result holding them, a copy of such) has the record on its item path.
 * - **A new value** drops the records of the parts of what it replaces.
 */

import type { Operation, OperationOf } from '../../../../surface/flow/flow-ir.ts';
import { clonesOf } from '../../../flow/given-values.ts';
import { argumentFilling } from '../../../flow/passed-places.ts';
import { ownParameterOf } from '../../input.ts';
import type { At } from '../state/bindings.ts';
import {
  type ClonedFrom,
  clonedFromBoth,
  clonedFromOf,
  itemsOf,
} from '../state/flow-state/cloned-from.ts';
import type { NodeId } from '../state/node-numbering.ts';
import { partsMade } from '../state/nodes.ts';
import { placeNodeOf } from '../state/places.ts';
import { holdsPartsInside } from './nodes.ts';

/** Records where what `operation` gives, or writes into a place, came from by `clone`. */
export function cloneOrigins(at: At, operation: Operation): void {
  const { analysis } = at;
  if (operation.op === 'write') {
    const place = placeNodeOf(at, operation.place, () => true);
    if (place !== undefined) {
      recordCloned(at, place, clonedFromValue(at, operation.value));
    }
    return;
  }
  const into = 'into' in operation ? operation.into : undefined;
  if (into === undefined) {
    return;
  }
  recordCloned(at, into, clonedFrom(at, operation, into));
  const items = clonedItems(at, operation);
  if (items !== undefined) {
    recordCloned(at, itemsOf(analysis.nodes, into), items);
  }
  if (operation.op === 'make') {
    clonedParts(at, operation);
  }
}

/** Records where each part of a struct or tuple `make` made came from by `clone`, on its path. */
function clonedParts(at: At, { into, made, parts }: OperationOf<'make'>): void {
  const { nodes } = at.analysis;
  const type = nodes.typeOf(into);
  if (type === undefined || !holdsPartsInside(made)) {
    return;
  }
  for (const [part, node] of partsMade(
    type,
    parts,
    made.kind === 'struct' ? made.fields : undefined,
  )) {
    const path = nodes.knownPath(into, part);
    if (path !== undefined) {
      recordCloned(at, path, clonedFromValue(at, node));
    }
  }
}

/** Records where what `node`, given a new value, holds came from by `clone`, its parts' afresh. */
function recordCloned({ analysis, state }: At, node: NodeId, cloned: ClonedFrom | undefined): void {
  const parts = (each: NodeId): readonly NodeId[] =>
    analysis.nodes.pathsFrom(each).flatMap((path) => [path, ...parts(path)]);
  for (const part of parts(node)) {
    state.clones.delete(part);
  }
  if (cloned === undefined || cloned.size === 0) {
    state.clones.delete(node);
  } else {
    state.clones.set(node, cloned);
  }
}

/** Where what `value` holds came from by `clone`, through the path it names. */
function clonedFromValue({ analysis, state }: At, value: NodeId): ClonedFrom | undefined {
  return clonedFromOf(analysis.nodes, state, analysis.canonOf(state, value) ?? value);
}

/**
 * Where what `operation` gives, `into`, came from by `clone` (the banner): a `clone`'s value, and
 * what came to hold one. None of a part behind a handle.
 */
function clonedFrom(at: At, operation: Operation, into: NodeId): ClonedFrom | undefined {
  const { analysis, state } = at;
  const of = (value: NodeId) => clonedFromValue(at, value);
  switch (operation.op) {
    case 'copy':
      return of(operation.from);
    case 'read': {
      if (operation.part.kind === 'behind' || operation.part.kind === 'given') {
        return undefined;
      }
      const root = analysis.canonOf(state, operation.from);
      const path = root === undefined ? undefined : analysis.nodes.knownPath(root, operation.part);
      return (path === undefined ? undefined : of(path)) ?? of(operation.from);
    }
    case 'call':
      return clonesOf(analysis.nodes.flow, analysis.context.isClone).has(into)
        ? cloneGave(at, operation, into)
        : unionOf(calledOver(at, operation, 'value').map(of));
    default:
      return undefined;
  }
}

/**
 * Where the items what `operation` gives holds behind its node came from by `clone`, where they
 * alone did: a copy's, an array or a `Map` made of them, a call's result its summary holds them in.
 */
function clonedItems(at: At, operation: Operation): ClonedFrom | undefined {
  const { analysis, state } = at;
  const of = (value: NodeId) => clonedFromValue(at, value);
  if (operation.op === 'copy') {
    const from = analysis.canonOf(state, operation.from) ?? operation.from;
    return state.clones.get(itemsOf(analysis.nodes, from));
  }
  if (operation.op === 'make' && !holdsPartsInside(operation.made)) {
    return unionOf(operation.parts.map(of));
  }
  return operation.op === 'call' ? unionOf(calledOver(at, operation, 'items').map(of)) : undefined;
}

/**
 * What a `clone` call gave, `into`: shares its nodes with what it was cloned from and every
 * variable holding that node there, and with what that came from by `clone` in turn.
 */
function cloneGave(at: At, call: OperationOf<'call'>, into: NodeId): ClonedFrom {
  const { analysis, state } = at;
  const { flow } = analysis.nodes;
  const [argument] = call.arguments;
  const source = argument?.kind === 'value' ? analysis.canonOf(state, argument.value) : undefined;
  if (source === undefined) {
    return new Map();
  }
  const variables = flow.values.flatMap((value, each) =>
    value.kind === 'variable' && each !== source && state.reach.aliases(each, source) ? [each] : [],
  );
  const own = new Map([source, ...variables].map((each) => [each, new Set([into])]));
  // What the source came from by `clone`, this one more `clone` away.
  const earlier = [...(clonedFromOf(analysis.nodes, state, source) ?? [])].map(
    ([each, via]) => [each, new Set([...via, into])] as const,
  );
  return clonedFromBoth(new Map(earlier), own);
}

/** The arguments of `call` its callee's summary relates its result, or its result's items, to. */
function calledOver(
  { analysis }: At,
  call: OperationOf<'call'>,
  related: 'value' | 'items',
): readonly NodeId[] {
  const summary =
    call.call.kind === 'function' ? analysis.context.calleeSummary(call.call) : undefined;
  if (summary === undefined) {
    return [];
  }
  const { result } = summary;
  const relations = related === 'value' ? result.relations : (result.items?.relations ?? []);
  return relations.flatMap(({ input }) => {
    const index = ownParameterOf(input);
    const argument = index === undefined ? undefined : argumentFilling(call, index);
    return argument === undefined ? [] : [argument];
  });
}

/** What every one of `found` says a node's `clone`s came from, together; none if none does. */
function unionOf(found: readonly (ClonedFrom | undefined)[]): ClonedFrom | undefined {
  return found.reduce<ClonedFrom | undefined>(
    (all, each) => (each === undefined ? all : clonedFromBoth(all, each)),
    undefined,
  );
}
