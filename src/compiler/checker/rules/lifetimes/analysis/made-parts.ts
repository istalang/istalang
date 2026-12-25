/**
 * The parts of a struct or a tuple a body makes (design.md §5.7): each stands at the path a read of
 * it names, so reading one gives that part, apart from the others; and what a function value put
 * into one runs is known where it is read back, as what a closure captured is.
 */

import type { OperationOf, Part } from '../../../surface/flow/flow-ir.ts';
import type { Type } from '../../../types/type/index.ts';
import type { At } from './state/bindings.ts';
import type { NodeId } from './state/node-numbering.ts';
import { carryCallee, carryPaths } from './state/paths.ts';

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
