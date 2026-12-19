/**
 * What the `nodes` grain records for the copy demands (proposal 25B, rule 2; ../../../copies/): at
 * each node an operation opens, or code it runs unseen may open, the other holders that node has
 * there, as the analysis knows them: each holds the node, directly or through what it holds, and
 * the demands take them as found, deciding only which still hold there (liveness, held reads) and
 * which came from `clone`, off the flow.
 *
 * - **Its holders** are found as holders.ts says: a value of the flow, or state the flow doesn't
 *   own, with clone partners apart.
 * - **Code run unseen** (other executions at a wait, a call of a function value nobody sees) may
 *   open what it reaches and doesn't only read (../unseen/index.ts), each such node an opening whose
 *   opener is that node's own holder: state, or a variable in a cell a closure made here writes
 *   through, which that code may run, or which a closure outliving the body may write once it runs
 *   (`noteOutlivingOpenings`). It, and a disposal, open state past what shares a node with it
 *   (state-openings.ts).
 */

import { transientsOf } from '../../../../surface/flow/flow-graph.ts';
import type { FlowBlock, Operation, ValueId } from '../../../../surface/flow/flow-ir.ts';
import { openedCaptures } from '../../summaries/summary.ts';
import type { BodyAnalysis } from '../body.ts';
import type { FlowState } from '../state/flow-state/facts.ts';
import type { NodeId } from '../state/node-numbering.ts';
import type { Nodes } from '../state/nodes.ts';
import {
  type ClonePartner,
  type CopyHolder,
  holderOf,
  mayHoldNode,
  nodeHoldersOf,
} from './holders.ts';

/** An opening as noted, before the run says where it was made. */
type NotedOpening = Omit<OpeningBase, 'at'> & OpenedBy;

/** Where an opening is made: at an operation, or at a returning block's exit. */
export type OpeningAt =
  | { readonly kind: 'operation'; readonly operation: Operation }
  | { readonly kind: 'exit'; readonly block: FlowBlock };

/**
 * What opens: the operation itself, code it runs that nobody sees, or a disposal, with what it lets
 * go of (the banner).
 */
export type OpenedBy =
  | { readonly by: 'operation' | 'unseen' }
  | { readonly by: 'disposal'; readonly letGo: readonly LetGo[] };

/**
 * What a body's recording run notes for the copy demands: the openings each operation, and each
 * returning exit, made, which the run (../index.ts), knowing where, settles once it has run.
 */
export class CopyRecord {
  readonly openings: CopyOpening[] = [];
  readonly #noted: NotedOpening[] = [];

  /** Notes an opening of the operation or exit running. */
  note(opening: NotedOpening): void {
    this.#noted.push(opening);
  }

  /** Records what was noted as `operation`'s openings. */
  ran(operation: Operation): void {
    this.#settle({ kind: 'operation', operation });
  }

  /** Records what was noted as the openings of `block`'s returning exit. */
  exited(block: FlowBlock): void {
    this.#settle({ kind: 'exit', block });
  }

  #settle(at: OpeningAt): void {
    this.openings.push(...this.#noted.map((noted) => ({ ...noted, at })));
    this.#noted.length = 0;
  }
}

/** A node opened where `at` says, with its holders there. */
export interface OpeningBase {
  readonly at: OpeningAt;
  readonly opener: CopyHolder;
  /**
   * Whether the node opened is its opener's own: the value, or a part inside it; not an item of an
   * unbounded node it holds, a node of its own.
   */
  readonly own: boolean;
  readonly holders: readonly CopyHolder[];
  /** The holders sharing it through `clone`s alone (the banner), none of `holders`. */
  readonly partners: readonly ClonePartner[];
}

/** A node opened, by what `by` says (`OpenedBy`). */
export type CopyOpening = OpeningBase & OpenedBy;

/**
 * A node a disposal may let go of, with the other holders of it there, found as an opening's are: a
 * value of the flow, or the old value of a place a write replaces.
 */
export type LetGo =
  | { readonly kind: 'value'; readonly value: ValueId; readonly holders: readonly CopyHolder[] }
  | { readonly kind: 'replaced'; readonly holders: readonly CopyHolder[] };

/** Where an opening is noted: its analysis, and its state there. */
export interface Located {
  readonly analysis: BodyAnalysis;
  readonly state: FlowState;
}

/**
 * Notes, on the recording run of a grain that records them, that the operation running opens
 * `opened`, or that code it runs unseen may (`unseen`).
 */
export function noteCopyOpenings(
  located: Located,
  opened: readonly NodeId[],
  unseen: boolean,
): void {
  if (records(located)) {
    noteOpenings(located, opened, { by: unseen ? 'unseen' : 'operation' });
  }
}

/** Notes that `opened` is opened, by what `by` says. */
export function noteOpenings(
  { analysis, state }: Located,
  opened: readonly NodeId[],
  by: OpenedBy,
): void {
  const { nodes } = analysis;
  // A handle is opened through its state, which the node behind it stands for where it is named,
  // and so is a cell, and any value holding no unbounded node by value, which holds what is opened
  // only behind a handle; a transient's cell, the global every execution shares, through the value
  // the transient names in the flow.
  const values = opened
    .map((node) => transientOf(nodes, node) ?? node)
    .filter((node) => {
      const type = nodes.typeOf(node);
      return type === undefined || analysis.context.facts.holdsUnbounded(type);
    });
  for (const node of values) {
    const opener = holderOf(nodes, node, 'storage');
    if (opener !== undefined && opensAs({ analysis, state }, opener, by)) {
      const own = isOwnNode(nodes, node);
      const found = nodeHoldersOf({ analysis, state }, { node, opener, own });
      const holds = (holder: CopyHolder) => mayHoldNode(analysis, holder);
      analysis.copies.note({
        opener,
        own,
        holders: found.holders.filter(holds),
        partners: found.partners.filter(({ holder }) => holds(holder)),
        ...by,
      });
    }
  }
}

/**
 * Whether what opens a node of `opener`'s opens it as `opener`: the operation itself always; code
 * nobody sees opens state, a value of the flow it reaches opened through that state, but a
 * variable in a cell a closure made here writes, which that code may run (`writtenByClosures`).
 */
function opensAs(located: Located, opener: CopyHolder, { by }: OpenedBy): boolean {
  return by === 'operation' || opener.kind === 'kept' || writtenByClosures(located, opener.value);
}

/**
 * Notes, at a returning exit, what closures made here that outlive the body, given back with
 * `value` or leaked into state, may open once they run, any time after: the variables they write
 * through, which no caller sees, as code nobody sees opens them (`opensAs`). A second holder of one
 * the body made of what its caller still holds (`let ys = xs` of a plain parameter) is so asked for
 * its `clone` where it is made; holders let go at the exit are none, and a closure that dies with
 * the body opened what it did where it ran.
 */
export function noteOutlivingOpenings(located: Located, value: NodeId | undefined): void {
  const { analysis, state } = located;
  const outliving = [...(value === undefined ? [] : [value]), ...state.reach.leaked()].flatMap(
    (root) => [root, ...state.reach.aliasesOf(root), ...state.reach.reachedFrom(root)],
  );
  const variables = new Set(
    outliving.flatMap((node) => {
      const closure = state.callees.get(node);
      return closure?.kind === 'closure'
        ? openedCaptures(closure.summary, closure.parts).filter((part) =>
            analysis.nodes.isCell(part),
          )
        : [];
    }),
  );
  noteCopyOpenings(located, [...variables], true);
}

/**
 * Whether `variable` lives in a cell a closure made here writes through, as that closure's summary
 * says: a capture it only reassigns copies nothing (`openedCaptures`).
 */
function writtenByClosures({ analysis }: Located, variable: ValueId): boolean {
  const { nodes } = analysis;
  return (
    nodes.isCell(variable) &&
    nodes.flow.blocks.some(({ operations }) =>
      operations.some((operation) => {
        if (operation.op !== 'make' || operation.made.kind !== 'closure') {
          return false;
        }
        if (!operation.parts.includes(variable)) {
          return false;
        }
        const { made, site, into, parts } = operation;
        const { summary } = analysis.analyzeNested(made.function, site, nodes.typeOf(into));
        return openedCaptures(summary, parts).includes(variable);
      }),
    )
  );
}

/** The transient whose cell `node` is, if it is one. */
function transientOf(nodes: Nodes, node: NodeId): ValueId | undefined {
  const variable = nodes.variableInCell(node);
  return variable !== undefined && transientsOf(nodes.flow).includes(variable)
    ? variable
    : undefined;
}

/** Whether `node` is a value's own node: the value, or read inside it, never through a node. */
function isOwnNode(nodes: Nodes, node: NodeId): boolean {
  const read = nodes.pathOf(node);
  return read === undefined || (read.kind === 'part' && isOwnNode(nodes, read.root));
}

/** Whether the run `located` is on records the copy demands' openings. */
export function records({ analysis }: Located): boolean {
  return analysis.recording && analysis.context.policy.recordsCopies;
}
