/**
 * Replacing a stored value changes its reach and every fact naming that particular value.
 * Only an exact copy preserves an origin, a future's settlement, or a result's parts known apart
 * (S1). A possible write keeps prior
 * may-reach edges and forgets facts that require the old value to have survived.
 *
 * A struct or a tuple made has its parts at the paths reads of them name (design.md §5.7), so
 * reading one gives that part apart from the others; and what a function value put into one runs
 * is known where it is read back, as what a closure captured is.
 */

import { isKeyedFit, type WrittenFit } from '../../../../surface/body/checked-fit.ts';
import type { OperationOf, Part } from '../../../../surface/flow/flow-ir.ts';
import { isExact } from '../../../../types/fitting/fit/index.ts';
import type { Type } from '../../../../types/type/index.ts';
import { exactInputKey } from '../../input.ts';
import type { BodyAnalysis } from '../body.ts';
import type { At, Bound } from './bindings.ts';
import type { FlowState, Settled } from './flow-state/facts.ts';
import type { NodeId } from './node-numbering.ts';
import type { InputSlot, Nodes } from './nodes.ts';
import { carryCallee, carryPaths, endPathsFrom, endPathsThrough } from './paths.ts';

type Change =
  | { readonly kind: 'copy'; readonly from: NodeId; readonly fit?: WrittenFit | undefined }
  | { readonly kind: 'mutation'; readonly from?: NodeId };

/**
 * The values `value` holds directly as it was made (`FlowState.madeOf`): itself where it is its own
 * source.
 */
export function sourcesOf(state: Pick<FlowState, 'madeOf'>, value: NodeId): readonly NodeId[] {
  return state.madeOf.get(value) ?? [value];
}

/**
 * What `into`, made just now, was made of: `parts`, held inside its node where it is a struct, a
 * tuple or a variant; and whether it is made here (`FlowState.madeHere`).
 */
export function madeOfParts(
  state: FlowState,
  { into, made, parts }: Pick<OperationOf<'make'>, 'into' | 'made' | 'parts'>,
): void {
  const holdsParts = made.kind === 'struct' || made.kind === 'tuple' || made.kind === 'variant';
  if (holdsParts) {
    state.madeOf.set(
      into,
      parts.flatMap((part) => sourcesOf(state, part)),
    );
  } else {
    state.madeOf.delete(into);
  }
  const collection = made.kind === 'array' || made.kind === 'map';
  markMadeHere(
    state,
    into,
    collection || (holdsParts && parts.every((part) => state.madeHere.has(part))),
  );
}

/** Records whether `into` holds a value the flow made of nothing it was given (`madeHere`). */
function markMadeHere(state: FlowState, into: NodeId, madeHere: boolean): void {
  if (madeHere) {
    state.madeHere.add(into);
  } else {
    state.madeHere.delete(into);
  }
}

export function changeValue(at: At, into: NodeId, change: Change): void {
  const { analysis, state } = at;
  const { nodes } = analysis;
  if (change.kind === 'copy' && change.from === into) {
    return;
  }
  recordReassignment(analysis, into);
  endPathsFrom(nodes, state, into);
  state.canon.delete(into);
  state.callees.delete(into);
  state.gives.delete(into);
  state.parts.delete(into);
  if (change.kind === 'copy') {
    state.madeOf.set(into, sourcesOf(state, change.from));
    markMadeHere(state, into, state.madeHere.has(change.from));
    copyValue(at, into, change);
  } else if (change.from !== undefined) {
    state.reach.contain(into, change.from);
  }
}

/** Reestablish only the facts guaranteed by this copy, including any value-preserving fit. */
function copyValue(
  { analysis, state }: At,
  into: NodeId,
  change: Extract<Change, { kind: 'copy' }>,
): void {
  const { nodes } = analysis;
  if (nodes.isTracked(into)) {
    if (state.reach.isLive(change.from)) {
      state.reach.copy(into, change.from);
    } else {
      // A live empty projection records a known store of a value with no tracked handles.
      state.reach.fresh(into);
    }
  }
  const destination = nodes.flow.values[into];
  if (destination === undefined) {
    // Projecting a cell's entire stored value into one of that value's own captures is finite
    // at its reach. Copying its environment recursively would expand the same closure forever.
    return;
  }
  // A value holding nothing tracked has no live path, yet the functions its parts run are carried.
  if (!nodes.isTracked(into) || state.reach.isLive(change.from)) {
    carryPaths(nodes, state, into, change.from);
  }
  const preserves = change.fit === undefined || (!isKeyedFit(change.fit) && isExact(change.fit));
  const named = preserves ? analysis.canonOf(state, change.from) : undefined;
  if (named !== undefined && destination.kind === 'temporary') {
    state.canon.set(into, named);
  }
  const known = preserves ? state.callees.get(change.from) : undefined;
  if (known !== undefined) {
    state.callees.set(into, known);
  }
  carryGiven(nodes, state, { from: change.from, into, preserves });
  carryLends(state, change.from, into);
}

/** `into`, a copy of the future `from`, is the same future: awaiting it ends the same lends. */
function carryLends(state: FlowState, from: NodeId, into: NodeId): void {
  for (const [call, lend] of state.lends) {
    if (lend.futures.has(from) && !lend.futures.has(into)) {
      state.lends.set(call, { ...lend, futures: new Set([...lend.futures, into]) });
    }
  }
}

/**
 * What a future `from` settles with, and, by an exact copy, the parts of a result it knows apart,
 * as `into`, its copy, gives them.
 */
function carryGiven(
  nodes: Nodes,
  state: FlowState,
  {
    from,
    into,
    preserves,
  }: { readonly from: NodeId; readonly into: NodeId; readonly preserves: boolean },
): void {
  const gives = state.gives.get(from);
  if (gives !== undefined) {
    state.gives.set(into, carriedSettled(nodes, gives, from, into));
  }
  const parts = preserves ? state.parts.get(from) : undefined;
  if (parts !== undefined) {
    const carried = [...parts].map(
      ([key, settled]) => [key, carriedSettled(nodes, settled, from, into)] as const,
    );
    state.parts.set(into, new Map(carried));
  }
}

/** `settled` as `into`, a copy of `from`, gives it: each slot of `from`'s, `into`'s (paths.ts). */
function carriedSettled(nodes: Nodes, settled: Settled, from: NodeId, into: NodeId): Settled {
  const relations = settled.relations.map((given) => {
    const path = nodes.pathOf(given.node);
    return path?.part.kind === 'related' && path.root === from
      ? { ...given, node: nodes.path(into, path.part, path.type) }
      : given;
  });
  return { ...settled, relations };
}

/** A write to a variable starting as an input reassigns that input. */
function recordReassignment(analysis: BodyAnalysis, variable: NodeId): void {
  if (analysis.nodes.flow.values[variable]?.kind !== 'variable') {
    return;
  }
  for (const slot of analysis.nodes.inputs) {
    if (slot.value === variable) {
      recordWrite(analysis, slot);
    }
  }
}

/**
 * A write to caller-visible storage, a reference parameter, a captured cell or a global, is
 * observable independently of any newly reachable value.
 */
function recordWrite(analysis: BodyAnalysis, { input, value }: InputSlot): void {
  const callerVisible =
    input.kind === 'cell' ||
    input.kind === 'global' ||
    (input.kind === 'parameter' && analysis.references.has(value));
  if (analysis.recording && callerVisible) {
    analysis.reassigns.set(exactInputKey(input), input);
  }
}

/** A reference or captured cell a summary says may have received a new value. */
export function mayReassign(at: At, bound: Bound): void {
  const { owner } = bound;
  if (owner === undefined) {
    for (const node of bound.nodes) {
      cellMayChange(at, node);
    }
  } else if (owner.kind === 'heap') {
    if (owner.holder.exact) {
      cellMayChange(at, owner.holder.node);
    } else {
      endPathsThrough(at.analysis.nodes, at.state, owner.holder);
    }
  } else {
    changeValue(at, owner.variable, { kind: 'mutation' });
  }
}

/** Forget lexical value facts only for cells that could be this instance. */
export function cellMayChange(at: At, cell: NodeId): void {
  const { analysis, state } = at;
  endPathsThrough(analysis.nodes, state, { node: cell, exact: true });
  for (const each of [cell, ...state.reach.aliasesOf(cell)]) {
    const variable = analysis.nodes.variableInCell(each);
    if (variable !== undefined) {
      changeValue(at, variable, { kind: 'mutation' });
    }
    const slot =
      variable === undefined ? analysis.nodes.inputs.find(({ node }) => node === each) : undefined;
    if (slot !== undefined) {
      recordWrite(analysis, slot);
    }
  }
}

/**
 * What the function values a struct or a tuple made here holds run, noted at the paths reads of
 * its parts name, with what each captured: a value holding nothing tracked is no node, yet what it
 * runs is carried (`FlowState.callees`), as a closure's captured function is.
 */
export function calleesMade(
  { analysis, state }: At,
  { into, made, parts }: OperationOf<'make'>,
): void {
  const type = analysis.nodes.typeOf(into);
  if (type === undefined || (made.kind !== 'struct' && made.kind !== 'tuple')) {
    return;
  }
  const fields = made.kind === 'struct' ? made.fields : undefined;
  for (const [part, node] of partsMade(type, parts, fields)) {
    if (state.callees.has(node)) {
      const path = analysis.nodes.path(into, part, analysis.nodes.typeOf(node));
      carryCallee(state, path, node);
      carryPaths(analysis.nodes, state, path, node);
    }
  }
}

/** What a function value read out of a part runs, where the value it was put into noted it. */
export function calleeRead(
  { analysis, state }: At,
  { into, from, part }: OperationOf<'read'>,
): void {
  const root = analysis.canonOf(state, from) ?? from;
  const path = analysis.nodes.knownPath(root, part);
  if (path !== undefined && state.callees.has(path)) {
    carryCallee(state, into, path);
    carryPaths(analysis.nodes, state, into, path);
  }
}

/**
 * The parts of a value made here, each the path a read of it names, so reading one gives that
 * part, apart from the others (design.md §5.7), with the paths named in it, as a copy of it has.
 */
export function madeParts(
  { analysis, state }: At,
  { into, made, parts }: OperationOf<'make'>,
): void {
  const type = analysis.nodes.typeOf(into);
  if (type === undefined || (made.kind !== 'struct' && made.kind !== 'tuple')) {
    return;
  }
  const fields = made.kind === 'struct' ? made.fields : undefined;
  for (const [part, node] of partsMade(type, parts, fields)) {
    const partType = analysis.nodes.typeOf(node);
    if (partType !== undefined && state.reach.isLive(node) && analysis.nodes.isTracked(node)) {
      const path = analysis.nodes.path(into, part, partType);
      state.reach.copy(path, node);
      carryPaths(analysis.nodes, state, path, node);
      state.reach.addAlias(path, into);
    }
  }
}

/**
 * The parts a value made of `parts` (a struct of `type`, each the field `fields` names, or a tuple)
 * has, each as a read names it: a field by its name.
 */
function partsMade(
  type: Type,
  parts: readonly NodeId[],
  fields: readonly (string | undefined)[] | undefined,
): readonly (readonly [Part, NodeId])[] {
  return parts.flatMap((part, index): (readonly [Part, NodeId])[] => {
    if (fields === undefined) {
      return [[{ kind: 'step', step: index }, part]];
    }
    const name = fields[index];
    return name === undefined
      ? []
      : [[{ kind: 'step', step: { kind: 'field', of: type, name } }, part]];
  });
}
