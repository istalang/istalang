/**
 * What a place is (flow-ir.ts `Place`), for a write into it or a call given it by `&`: the node
 * standing for its value, and what owns it (design.md §2).
 *
 * - A path crossing a handle (`x->f`, `*x`) lands in that handle's cell: in the root's own handle
 *   when the root is it, else in one the root reaches, known only as reached from the root.
 * - A path crossing none lands in the root variable's storage: a captured `let`'s cell, a
 *   reference parameter's caller's place, or a plain variable, which is no object and closes no
 *   cycle.
 * - The place's value is stood for by its root, which holds it as a part or reaches it.
 */

import type { Place } from '../../../../surface/flow/flow-ir.ts';
import type { BodyAnalysis, Holder, Written } from '../body.ts';
import type { At } from './bindings.ts';
import type { FlowState } from './flow-state.ts';
import type { NodeId } from './node-numbering.ts';
import { readKindOf } from './paths.ts';
import { changeValue } from './value-change.ts';

/** What owns a place: a handle's or cell's object, a reference parameter, or a variable. */
export type Owner =
  | { readonly kind: 'heap'; readonly holder: Holder }
  | { readonly kind: 'value'; readonly variable: NodeId }
  | { readonly kind: 'reference'; readonly variable: NodeId };

interface PlaceTarget {
  readonly value: NodeId;
  readonly owner: Owner;
}

export function placeTarget(analysis: BodyAnalysis, state: FlowState, place: Place): PlaceTarget {
  const root = analysis.canonOf(state, place.root) ?? place.root;
  const { grain } = analysis.context.facts;
  const through = place.path.findLastIndex(({ part }) => readKindOf(part, grain) === 'through');
  const type = analysis.nodes.typeOf(root);
  if (through >= 0 && type !== undefined) {
    return {
      value: root,
      owner: { kind: 'heap', holder: { node: root, exact: through === 0, type } },
    };
  }
  if (analysis.nodes.isCell(root)) {
    const cell = analysis.nodes.cell(root);
    const cellType = analysis.nodes.typeOf(cell);
    if (cellType !== undefined && state.reach.isLive(cell)) {
      return {
        value: root,
        owner: { kind: 'heap', holder: { node: cell, exact: true, type: cellType } },
      };
    }
  }
  if (analysis.references.has(root)) {
    return { value: root, owner: { kind: 'reference', variable: root } };
  }
  return { value: root, owner: { kind: 'value', variable: root } };
}

/**
 * After `value` is written into a place `holder`'s own cell holds, the variable `place` naming that
 * place's value holds it too: a captured `let` is its cell's value and a variable at once.
 */
export function placeHolds(at: At, holder: Written, place: NodeId, value: NodeId): void {
  if (place !== holder.node && holder.exact) {
    changeValue(at, place, { kind: 'mutation', from: value });
  }
}

/**
 * After a callee's effect keeps `value` in a place `holder`'s own cell holds, the variable `place`
 * naming that place's value holds it (`placeHolds`); a function value there reaches it, as a
 * closure reaches what it captured, never being it. Reaching it for any value was tried: an array
 * in a cell then holds its item twice over, and the copy demands report its next opening again.
 */
export function placeReaches(at: At, holder: Written, place: NodeId, value: NodeId): void {
  placeHolds(at, holder, place, value);
  const type = at.analysis.nodes.typeOf(place);
  if (place !== holder.node && holder.exact && type?.kind === 'function') {
    at.state.reach.hold(place, value);
  }
}
