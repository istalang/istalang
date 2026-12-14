/**
 * The openings of state the `nodes` grain notes for the copy demands (index.ts), past every value
 * of the flow alive there sharing a node with state: by code nobody sees, and by a disposal.
 *
 * - **A disposal** a holder letting go of a value that may reach a disposable may run (proposal
 *   25B, rule 6: a release, a write replacing a part, a reassignment, the function's end) is code
 *   nobody sees opening state, past all those but one handed into the place or variable let go
 *   of. It notes what it lets go of (`LetGo`), each value, or a place's old value, with the other
 *   holders of its node, found as an opening's are, and a value sharing a node with state held by
 *   state too; the demands decide where one runs, and which of those still hold as it does
 *   (../../../copies/holders/disposals.ts).
 */

import type { ValueId } from '../../../../surface/flow/flow-ir.ts';
import type { NodeId } from '../state/node-numbering.ts';
import {
  type CopyHolder,
  holderOf,
  mayHoldNode,
  namesState,
  nodeHoldersOf,
  stateHolder,
} from './holders.ts';
import type { LetGo, Located, OpenedBy } from './index.ts';

/**
 * Notes, where code nobody sees runs, that it may open state the flow shares a node with whatever
 * node of it is still named: every value of the flow alive there sharing one is a holder it may
 * open past.
 */
export function noteStateOpening(located: Located): void {
  if (records(located)) {
    noteStateOpened(located, () => false, { by: 'unseen' });
  }
}

/**
 * Notes that a disposal may run here (the banner), opening state as code nobody sees does, past
 * every value of the flow alive here but one `handedOn` into what lets go of its old value, letting
 * go of the values of the flow `letting`.
 */
export function noteDisposalOpening(
  located: Located,
  {
    handedOn,
    letting,
  }: { readonly handedOn: (value: ValueId) => boolean; readonly letting: readonly NodeId[] },
): void {
  if (!records(located)) {
    return;
  }
  const { analysis, state } = located;
  const letGo = letting.flatMap((value): readonly LetGo[] => {
    const opener = holderOf(analysis.nodes, value, 'storage');
    if (opener === undefined || !state.reach.isLive(value)) {
      return [];
    }
    // A value sharing a node with state is held by that state, whoever else holds it.
    const found = nodeHoldersOf(located, { node: value, opener, own: true });
    const others = [...found.holders, ...found.partners.map(({ holder }) => holder)];
    const holders = state.stateShares.has(value) ? [...others, stateHolder] : others;
    return [{ kind: 'value', value, holders }];
  });
  noteStateOpened(located, handedOn, { by: 'disposal', letGo });
}

/**
 * Notes that a write replacing what `node`, a place's value, holds may run a disposal, past the
 * holders of that value but `root`, the place's, and the value `written` there.
 */
export function noteReplacedOpening(
  located: Located,
  {
    node,
    root,
    written,
  }: { readonly node: NodeId; readonly root: NodeId; readonly written: ValueId },
): void {
  if (!records(located)) {
    return;
  }
  const opener = holderOf(located.analysis.nodes, root, 'storage') ?? stateHolder;
  const found = nodeHoldersOf(located, { node, opener, own: false });
  const holders = [...found.holders, ...found.partners.map(({ holder }) => holder)].filter(
    (holder) => !(holder.kind === 'value' && holder.value === written),
  );
  noteStateOpened(located, (value) => value === written, {
    by: 'disposal',
    letGo: [{ kind: 'replaced', holders }],
  });
}

/** Whether the run `located` is on records the copy demands' openings. */
function records({ analysis }: Located): boolean {
  return analysis.recording && analysis.context.policy.recordsCopies;
}

/** Notes state opened as `opened` says, past every value of the flow alive here but one `passed`. */
function noteStateOpened(
  { analysis, state }: Located,
  passed: (value: ValueId) => boolean,
  opened: OpenedBy,
): void {
  const size = analysis.nodes.flow.values.length;
  const holders = state.reach
    .live()
    .filter(
      (node) =>
        node >= 0 &&
        node < size &&
        !namesState(analysis.nodes, node) &&
        !passed(node) &&
        state.stateShares.has(node),
    )
    .map((value): CopyHolder => ({ kind: 'value', value }))
    .filter((holder) => mayHoldNode(analysis, holder));
  analysis.copies.note({ opener: stateHolder, own: true, holders, partners: [], ...opened });
}
