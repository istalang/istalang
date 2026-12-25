/**
 * A copied value carries its named parts. Ending or mutating a value invalidates only the paths
 * that could change, including the proof that a captured cell is the current lexical instance.
 */

import type { Part, ValueId } from '../../../../surface/flow/flow-ir.ts';
import type { Type } from '../../../../types/type/index.ts';
import { isBehindPart } from '../../../flow/behind-parts.ts';
import type { Input } from '../../input.ts';
import { type Grain, nodesAreValues } from '../../type-facts/reach.ts';
import type { Holder } from '../body.ts';
import type { FlowState } from './flow-state/facts.ts';
import type { NodeId } from './node-numbering.ts';
import type { Nodes } from './nodes.ts';

/**
 * How a read reaches its part: through a node (a handle's cell, a future's value, and at the
 * `nodes` grain an unbounded value's items), inside a value, or, at the `nodes` grain, as a new
 * collection of a collection's items (`items`: an array pattern's rest).
 */
type ReadKind = 'through' | 'part' | 'items';
interface CaptureSlot {
  readonly source: NodeId;
  readonly kind: 'capture';
  readonly closure: ValueId;
  readonly index: number;
}
/**
 * A node a value keeps standing for `source`, a node what it gives relates to: what a future
 * settles with, a part of a call's result its callee relates apart. The relation outlives
 * `source`'s own node, which may end first.
 */
interface RelatedSlot {
  readonly kind: 'related';
  readonly source: NodeId;
}
export type NodePart = Part | CaptureSlot | RelatedSlot;

export function readKindOf(part: NodePart, grain: Grain): ReadKind | 'saved' {
  return part.kind === 'capture' || part.kind === 'related' ? 'saved' : partReadKindOf(part, grain);
}

/** How a read of the flow's part `part` reaches it, at `grain`. */
export function partReadKindOf(part: Part, grain: Grain): ReadKind {
  if (isBehindPart(part)) {
    return 'through';
  }
  return nodesAreValues(grain) ? itemReadKindOf(part) : 'part';
}

/** How a read reaches its part at the `nodes` grain, where a collection's items are behind it. */
function itemReadKindOf(part: Part): ReadKind {
  if (part.kind === 'item' || part.kind === 'element') {
    return 'through';
  }
  if (part.kind !== 'step' || typeof part.step === 'number') {
    return 'part';
  }
  switch (part.step.kind) {
    case 'item':
      return 'through';
    case 'rest':
      return 'items';
    default:
      return 'part';
  }
}

/**
 * Whether `input` is a parameter `isParameter` accepts, or a part of one inside its value: never a
 * handle's state, nor, unless `items`, an item read out of a collection, which is a node of its own
 * at the `nodes` grain.
 */
export function isParameterPart(
  input: Input,
  isParameter: (index: number) => boolean,
  items = true,
): boolean {
  switch (input.kind) {
    case 'parameter':
      return isParameter(input.index);
    case 'path':
      return isInsideRead(input.part, items) && isParameterPart(input.of, isParameter, items);
    default:
      return false;
  }
}

/** Whether a read of `part` stays inside the value: no handle's state, nor an item unless `items`. */
function isInsideRead(part: Part, items: boolean): boolean {
  if (isBehindPart(part)) {
    return false;
  }
  return items || partReadKindOf(part, 'nodes') !== 'through';
}

/** A path node: the part `part` of what `root` holds. */
export interface PathNode {
  readonly root: NodeId;
  readonly part: NodePart;
  readonly kind: ReadKind | 'saved';
  readonly type: Type | undefined;
}

/** Whether `read` reads a handle's state: what is behind a node that is no variable's cell. */
export function readsBehindHandle(nodes: Nodes, read: PathNode): boolean {
  return read.part.kind === 'behind' && !nodes.isCellNode(read.root);
}

/**
 * `into`, a copy of `from`, has the parts read of it read of `into` too: one value. A captured
 * function holding nothing tracked is no node, yet what it runs is carried (`FlowState.callees`).
 */
export function carryPaths(nodes: Nodes, state: FlowState, into: NodeId, from: NodeId): void {
  for (const path of nodes.pathsFrom(from).filter((each) => isKnownPath(state, each))) {
    const read = nodes.pathOf(path);
    if (read !== undefined) {
      const carried = nodes.path(into, read.part, read.type);
      if (state.reach.isLive(path)) {
        state.reach.copy(carried, path);
      }
      carryCallee(state, carried, path);
      const cell = state.canon.get(path);
      if (cell !== undefined && read.kind === 'saved') {
        state.canon.set(carried, cell);
      } else {
        state.canon.delete(carried);
      }
      carryPaths(nodes, state, carried, path);
    }
  }
}

/** Whether `path` is known in `state`: live, or a captured function whose code is. */
function isKnownPath(state: FlowState, path: NodeId): boolean {
  return state.reach.isLive(path) || state.callees.has(path);
}

/** `into`, one value with `from`, runs what `from` does, where known. */
export function carryCallee(state: FlowState, into: NodeId, from: NodeId): void {
  const known = state.callees.get(from);
  if (known === undefined) {
    state.callees.delete(into);
  } else {
    state.callees.set(into, known);
  }
}

/** Ends the paths read from `root`, and from those. */
export function endPathsFrom(nodes: Nodes, state: FlowState, root: NodeId): void {
  for (const path of nodes.pathsFrom(root)) {
    if (isKnownPath(state, path)) {
      endPath(nodes, state, path);
    }
  }
  for (const [value, named] of state.canon) {
    if (named === root) {
      state.canon.delete(value);
    }
  }
}

export function endPath(nodes: Nodes, state: FlowState, path: NodeId): void {
  endPathsFrom(nodes, state, path);
  state.reach.kill(path);
  state.canon.delete(path);
  state.callees.delete(path);
}

/**
 * Ends the paths read through the cell `holder`'s write lands in: through a handle that may be
 * it, or, where the holder is known only as reached from a node (`exact` false), one that node
 * may reach. A path through any other cell names what it did.
 */
export function endPathsThrough(
  nodes: Nodes,
  state: FlowState,
  { node: holder, exact }: Pick<Holder, 'node' | 'exact'>,
): void {
  const written = (root: NodeId) =>
    state.reach.aliases(root, holder) || (!exact && state.reach.reaches(holder, root));
  const through = nodes.allPaths().filter((path) => {
    const read = nodes.pathOf(path);
    return read?.kind === 'through' && state.reach.isLive(path) && written(read.root);
  });
  for (const path of through.filter((each) => state.reach.isLive(each))) {
    endPath(nodes, state, path);
  }
}
