/**
 * What the `nodes` grain records for the copy demands (proposal 25B, rule 2; ../../copies/): at each
 * node an operation opens, or code it runs unseen may open, the other holders that node has there,
 * as the analysis knows them. It knows only who may hold; the demands decide which of them still
 * hold there (liveness, held reads) and which came from `clone`, off the flow.
 *
 * - **A holder** is a value of the flow, a variable or a temporary, or state the flow doesn't own
 *   (`kept`): a capture, a handle's state, a global, all one to the demands, which count the flow's
 *   own holders against state. A parameter as given is its variable. A part
 *   read inside a value, or an item of a value's unbounded node, is held through that value, so the
 *   value stands for it.
 * - **The opener's own storage** holds no second time: whatever stands for the same holder as the
 *   node opened (its containers, the parts read out of it, a temporary naming it), and the handle
 *   whose state is opened.
 * - **Code run unseen** (other executions at a wait, a call of a function value nobody sees) may
 *   open what it reaches and doesn't only read (unseen/index.ts), each such node an opening whose
 *   opener is that node's own holder.
 */

import type { Operation, ValueId } from '../../../surface/flow/flow-ir.ts';
import { isHandleType } from '../../../types/properties/handles.ts';
import type { BodyAnalysis } from './body.ts';
import type { FlowState } from './state/flow-state.ts';
import type { NodeId } from './state/node-numbering.ts';
import type { Nodes } from './state/nodes.ts';

/** An opening as noted, before the run says which operation made it. */
type NotedOpening = Omit<CopyOpening, 'operation'>;

/**
 * What a body's recording run notes for the copy demands: the openings each operation made, which
 * the run (index.ts), knowing the operation, settles once it has run.
 */
export class CopyRecord {
  readonly openings: CopyOpening[] = [];
  readonly #noted: NotedOpening[] = [];

  /** Notes an opening of the operation running. */
  note(opening: NotedOpening): void {
    this.#noted.push(opening);
  }

  /** Records what was noted as `operation`'s openings. */
  ran(operation: Operation): void {
    this.openings.push(...this.#noted.map((noted) => ({ ...noted, operation })));
    this.#noted.length = 0;
  }
}

/** A holder of a node, as a demand reads it (the banner). */
export type CopyHolder =
  | { readonly kind: 'value'; readonly value: ValueId }
  | { readonly kind: 'kept' };

/**
 * A holder of an opened node, and how the analysis finds it holding: directly, as the node itself
 * (`aliases`), or through what it holds (`reaches`), which a holder's own relations read alike for
 * what it keeps and for what an item it gave is kept in, so the demands trust it only where the
 * holder holds nothing but what it was made over (a cursor, a future).
 */
export interface FoundHolder {
  readonly holder: CopyHolder;
  readonly directly: boolean;
}

/** A node `operation` opens, or code it runs unseen may (`unseen`), with its holders there. */
export interface CopyOpening {
  readonly operation: Operation;
  readonly opener: CopyHolder;
  /**
   * Whether the node opened is its opener's own: the value, or a part inside it; not an item of an
   * unbounded node it holds, a node of its own.
   */
  readonly own: boolean;
  readonly holders: readonly FoundHolder[];
  readonly unseen: boolean;
}

/** Where an opening is noted: its analysis, and its state there. */
interface Located {
  readonly analysis: BodyAnalysis;
  readonly state: FlowState;
}

/**
 * Notes, on the recording run of a grain that records them, that the operation running opens
 * `opened`, or that code it runs unseen may (`unseen`).
 */
export function noteCopyOpenings(
  { analysis, state }: Located,
  opened: readonly NodeId[],
  unseen: boolean,
): void {
  if (!(analysis.recording && analysis.context.policy.recordsCopies)) {
    return;
  }
  const { nodes } = analysis;
  const live = state.reach.live();
  // A handle is opened through its state, which the node behind it stands for where it is named;
  // a variable's cell through the value the variable names.
  const values = opened
    .map((node) => nodes.variableInCell(node) ?? node)
    .filter((node) => {
      const type = nodes.typeOf(node);
      return type === undefined || !isHandleType(type);
    });
  for (const node of values) {
    const opener = holderOf(nodes, node);
    // Unseen code opens state; a value of the flow it reaches is opened through that state.
    if (opener !== undefined && !(unseen && opener.kind === 'value')) {
      const holders = live.flatMap((other): readonly FoundHolder[] => {
        const holder = other === node ? undefined : holderOf(nodes, other);
        if (
          holder === undefined ||
          sameHolder(holder, opener) ||
          (opener.kind === 'kept' && state.reach.isReadOutOf(node, other))
        ) {
          return [];
        }
        const directly = state.reach.aliases(other, node);
        return directly || state.reach.reaches(other, node) ? [{ holder, directly }] : [];
      });
      analysis.copies.note({
        opener,
        own: isOwnNode(nodes, node),
        holders: distinct(holders),
        unseen,
      });
    }
  }
}

/**
 * The holder `node` stands for (the banner): a flow value (a variable's cell is its variable),
 * `kept` state, or none for a value a call computes itself.
 */
function holderOf(nodes: Nodes, node: NodeId): CopyHolder | undefined {
  if (node < 0) {
    return { kind: 'kept' };
  }
  if (node < nodes.flow.values.length) {
    // A capture is state the flow shares with the function making its closure.
    return nodes.flow.captures.includes(node) ? { kind: 'kept' } : { kind: 'value', value: node };
  }
  const inCell = nodes.variableInCell(node);
  if (inCell !== undefined) {
    return { kind: 'value', value: inCell };
  }
  const slot = nodes.inputs.find((each) => each.node === node);
  if (slot !== undefined) {
    // A parameter as given is its variable's holder, which the demands judge by its words: the
    // caller's while plain, the flow's own once handed over (`mut`, `esc`).
    switch (slot.input.kind) {
      case 'parameter':
        return { kind: 'value', value: slot.value };
      case 'capture':
      case 'cell':
      case 'self':
      case 'global':
        return { kind: 'kept' };
      default:
        // What a call of a function input gives, or a watching handle may, is a value the flow is
        // handed, whose holders the demands meet where it is opened.
        return undefined;
    }
  }
  const read = nodes.pathOf(node);
  if (read === undefined || read.kind === 'saved') {
    return undefined;
  }
  const { part } = read;
  // Behind a handle is that handle's state; any other part, an item of an unbounded node, what a
  // variable's cell holds, or what a future gives, is held through what it was read out of: a
  // future holding what it gave lets go of it with the last holder of the future, and state
  // keeping the future is a holder of its own.
  if (part.kind === 'behind' && !nodes.isCellNode(read.root)) {
    return { kind: 'kept' };
  }
  return holderOf(nodes, read.root);
}

/** Whether `node` is a value's own node: the value, or read inside it, never through a node. */
function isOwnNode(nodes: Nodes, node: NodeId): boolean {
  const read = nodes.pathOf(node);
  return read === undefined || (read.kind === 'part' && isOwnNode(nodes, read.root));
}

function sameHolder(first: CopyHolder, second: CopyHolder): boolean {
  return first.kind === 'kept'
    ? second.kind === 'kept'
    : second.kind === 'value' && first.value === second.value;
}

/** One of each holder, found directly where any finding of it is. */
function distinct(found: readonly FoundHolder[]): readonly FoundHolder[] {
  return found.flatMap((each, index) =>
    found.findIndex((other) => sameHolder(other.holder, each.holder)) === index
      ? [
          {
            holder: each.holder,
            directly: found.some(
              (other) => sameHolder(other.holder, each.holder) && other.directly,
            ),
          },
        ]
      : [],
  );
}

/**
 * Notes, where code nobody sees runs, that it may open state the flow holds a read of whatever
 * node of it is still named: every value of the flow alive there is a holder it may open past, which
 * the demands narrow to the values read of state.
 */
export function noteStateOpening({ analysis, state }: Located): void {
  if (!(analysis.recording && analysis.context.policy.recordsCopies)) {
    return;
  }
  const size = analysis.nodes.flow.values.length;
  const holders = state.reach
    .live()
    .filter((node) => node >= 0 && node < size && !analysis.nodes.flow.captures.includes(node))
    .map((value): FoundHolder => ({ holder: { kind: 'value', value }, directly: true }));
  analysis.copies.note({
    opener: { kind: 'kept' },
    own: true,
    holders,
    unseen: true,
  });
}
