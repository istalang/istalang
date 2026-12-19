/**
 * A closure owns a slot for each value or cell it captured. Its creation operands may be reused
 * or released, so direct calls and higher-order calls both bind the slots on the callable value.
 * A mutable slot retains the cell and reads its contents at invocation.
 */

import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type { FlowFunction, OperationOf } from '../../../surface/flow/flow-ir.ts';
import { inputKey } from '../input.ts';
import { escapingCycles } from '../summaries/escaping.ts';
import { capturesWrittenBy } from '../summaries/summary.ts';
import type { Conversion } from '../summaries/summary-items.ts';
import { nodesAreValues } from '../type-facts/reach.ts';
import { openedLater } from './callers/inputs.ts';
import type { At, Bound } from './state/bindings.ts';
import type { MadeClosure } from './state/flow-state/facts.ts';
import { materialize } from './state/flow-state/index.ts';
import type { NodeId } from './state/node-numbering.ts';
import type { Nodes } from './state/nodes.ts';
import { endPathsFrom, endPathsThrough } from './state/paths.ts';
import { throughCell } from './state/reach-state/via.ts';
import { changeValue } from './state/value-change.ts';
import { givenBackOf } from './unseen/given-back.ts';

function slotsOf(nodes: Nodes, closure: MadeClosure, root: NodeId) {
  return closure.parts.map((part, index) => {
    const cell = nodes.isCell(part);
    const held = cell ? nodes.cell(part) : part;
    const slot = nodes.path(
      root,
      { kind: 'capture', closure: closure.value, index, source: held },
      nodes.typeOf(held),
    );
    return { part, index, slot, held, cell };
  });
}

export function captureClosure(
  { analysis, state }: At,
  { into, parts, site }: OperationOf<'make'>,
  flow: FlowFunction,
): readonly Conversion[] {
  const found = analysis.analyzeNested(flow, site, analysis.nodes.typeOf(into));
  const closure: MadeClosure = {
    kind: 'closure',
    value: into,
    flow,
    summary: found.summary,
    parts,
    isAsync: found.isAsync,
  };
  endPathsFrom(analysis.nodes, state, into);
  const tracked = analysis.nodes.isTracked(into);
  if (tracked) {
    state.reach.fresh(into);
  }
  state.callees.set(into, closure);
  const written = capturesWrittenBy(found.summary);
  for (const captured of slotsOf(analysis.nodes, closure, into)) {
    retainSlot({ analysis, state }, into, captured);
    const { part, index, cell } = captured;
    const type = analysis.nodes.typeOf(part);
    const parameter = cell && analysis.nodes.flow.parameters.includes(part);
    if (parameter && written.includes(index) && type !== undefined) {
      // The closure may run whenever on, so its write of a parameter, one `mut` its caller hands
      // over, opens it now (§6.1). A local it writes opens nothing its caller gives: a copy into
      // it is this body's own holder, which the closure's runs find (copy-openings).
      openedLater({ analysis, state }, [part], type);
    }
  }
  const cycles = escapingCycles(analysis.context.facts, found.summary, (input) =>
    found.inputTypes.get(inputKey(input)),
  );
  for (const cycle of cycles) {
    analysis.violate({ kind: 'closure' }, site, cycle, undefined);
  }
  return analysis.recording ? found.summary.conversions : [];
}

/** Keeps the captured handle and its indexed identity even after the original operand ends. */
function retainSlot(
  { analysis, state }: At,
  into: NodeId,
  { part, held, cell, slot }: ReturnType<typeof slotsOf>[number],
): void {
  if (cell && !state.reach.isLive(held) && analysis.nodes.isTracked(held)) {
    state.reach.fresh(held);
  }
  if (!state.reach.isLive(held)) {
    return;
  }
  state.reach.copy(slot, held);
  if (cell) {
    state.canon.set(slot, held);
    const type = analysis.nodes.typeOf(part);
    // A cell no write filled yet holds what its variable starts as: a parameter, as given.
    const written = analysis.nodes.path(held, { kind: 'behind' }, type);
    const content = state.reach.isLive(written) ? written : part;
    if (state.reach.isLive(content)) {
      const saved = analysis.nodes.path(slot, { kind: 'behind' }, type);
      state.reach.copy(saved, content);
    }
  }
  if (analysis.nodes.isTracked(into)) {
    // A captured variable's cell is its storage: what the closure reaches through it, it reaches
    // as that variable does, never as a second holder (state/reach-state/via.ts).
    state.reach.hold(into, slot, cell ? throughCell(held) : undefined);
  }
  if (!nodesAreValues(analysis.context.facts.grain)) {
    analysis.leak(state, held);
  }
}

export function capturedBindings(
  { analysis, state }: At,
  closure: MadeClosure,
  callee: NodeId,
): Map<string, Bound> {
  const bindings = new Map<string, Bound>();
  const slots = slotsOf(analysis.nodes, closure, callee);
  for (const { part, index, cell, slot } of slots) {
    const live = state.reach.isLive(slot);
    let value = slot;
    if (live && cell) {
      bindings.set(inputKey({ kind: 'cell', index }), { nodes: [slot], owner: undefined });
      value = analysis.nodes.path(slot, { kind: 'behind' }, analysis.nodes.typeOf(part));
      if (!state.reach.isLive(value)) {
        materialize(analysis.nodes, state, value);
      }
    }
    // A capture holding nothing tracked is no node, yet what it gives back still binds.
    bindings.set(inputKey({ kind: 'capture', index }), {
      nodes: live ? [value] : [],
      owner: undefined,
      givenBack: () => givenBackOf(analysis, part),
    });
  }
  return bindings;
}

/** An assignment replaces the entire cell known to be the current lexical instance. */
export function writeCell(
  { analysis, state }: At,
  into: NodeId,
  from: NodeId,
  site: NodeOf<string>,
): void {
  const { nodes } = analysis;
  if (!nodes.isCell(into)) {
    return;
  }
  const placeType = nodes.typeOf(into);
  const cell = nodes.cell(into);
  const type = nodes.typeOf(cell);
  if (type === undefined) {
    return;
  }

  if (!(state.reach.isLive(into) || state.reach.isLive(cell))) {
    state.reach.fresh(cell);
  }
  if (state.reach.isLive(from)) {
    analysis.write(state, { node: cell, exact: true, type }, from, site);
  } else {
    endPathsThrough(nodes, state, { node: cell, exact: true });
  }
  const owners = [
    cell,
    ...[...state.canon].flatMap(([slot, named]) => (named === cell ? [slot] : [])),
  ];
  for (const owner of owners) {
    const content = nodes.path(owner, { kind: 'behind' }, placeType);
    changeValue({ analysis, state }, content, { kind: 'copy', from });
  }
}
