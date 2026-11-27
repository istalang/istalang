/**
 * A copied value carries its named parts. Ending or mutating a value invalidates only the paths
 * that could change, including the proof that a captured cell is the current lexical instance.
 */

import type { Part, ValueId } from '../../../../surface/flow/flow-ir.ts';
import type { Type } from '../../../../types/type/index.ts';
import type { NodeId } from '../../reach/reach-state.ts';
import type { Holder } from '../body.ts';
import type { FlowState } from './flow-state.ts';
import type { Nodes } from './nodes.ts';

/** How a read reaches its part: through a handle's cell (or a future's value), or inside a value. */
type ReadKind = 'through' | 'part';
interface CaptureSlot {
  readonly source: NodeId;
  readonly kind: 'capture';
  readonly closure: ValueId;
  readonly index: number;
}
interface SettlementSlot {
  readonly kind: 'settlement';
  readonly source: NodeId;
}
export type NodePart = Part | CaptureSlot | SettlementSlot;

export function readKindOf(part: NodePart): ReadKind | 'saved' {
  if (part.kind === 'capture' || part.kind === 'settlement') {
    return 'saved';
  }
  return part.kind === 'behind' || part.kind === 'given' ? 'through' : 'part';
}

/** A path node: the part `part` of what `root` holds. */
export interface PathNode {
  readonly root: NodeId;
  readonly part: NodePart;
  readonly kind: ReadKind | 'saved';
  readonly type: Type | undefined;
}

/** `into`, a copy of `from`, has the parts read of it read of `into` too: one value. */
export function carryPaths(nodes: Nodes, state: FlowState, into: NodeId, from: NodeId): void {
  for (const path of nodes.pathsFrom(from).filter((each) => state.reach.isLive(each))) {
    const read = nodes.pathOf(path);
    if (read !== undefined) {
      const carried = nodes.path(into, read.part, read.type);
      state.reach.copy(carried, path);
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

/** Ends the paths read from `root`, and from those. */
export function endPathsFrom(nodes: Nodes, state: FlowState, root: NodeId): void {
  for (const path of nodes.pathsFrom(root)) {
    if (state.reach.isLive(path)) {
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
