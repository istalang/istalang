/**
 * What an analysis does differently at each grain (type-facts/reach.ts), chosen once per run
 * (grain-run.ts) and read by the operations, calls and findings it changes: the `handles` grain
 * finds cycles, the `nodes` grain sums up what copies read (proposal 25B, rule 5).
 *
 * - **Findings:** only the `handles` grain checks writes for cycles, lifts requirements to its
 *   callers and reports; the `nodes` grain records openings, writes and moves instead
 *   (nodes.ts, ../callers/inputs.ts), which no `handles` analysis ever does.
 * - **Callbacks:** the `nodes` grain substitutes what a caller passes for a function parameter at
 *   each call (calls/invocations.ts); the `handles` grain runs one as unseen code relying on
 *   separations, with its producer where one commutes, its cycle checks resting on that
 *   (../unseen/, summaries/producer.ts).
 * - **Values made and read:** an unbounded value is transparent to the `handles` grain, a node of
 *   its own to the `nodes` grain (nodes.ts).
 * - **A sync call's result** holds of a place given by `&` what owns it at the `handles` grain, as
 *   an async call's does at both; at the `nodes` grain only what its summary says.
 */

import type { OperationOf, Place } from '../../../../surface/flow/flow-ir.ts';
import type { Grain } from '../../type-facts/reach.ts';
import type { Holder } from '../body.ts';
import { written } from '../callers/inputs.ts';
import type { At } from '../state/bindings.ts';
import type { NodeId } from '../state/node-numbering.ts';
import { changeValue } from '../state/value-change.ts';
import { type MadePart, nodeItemRead, nodeMadePart, nodeWrite } from './nodes.ts';

/** What an analysis does at one grain (the banner). */
export interface GrainPolicy {
  /** Whether it finds cycles: checks writes, lifts requirements and separations, reports. */
  readonly findsCycles: boolean;
  /** Whether a call substitutes what it passes for a function parameter (calls/invocations.ts). */
  readonly substitutesCallbacks: boolean;
  /** Whether a sync call's result holds what owns each place it was given by `&`. */
  readonly syncResultHoldsPlaces: boolean;
  /**
   * Whether a value a call gives read through an input is that input's item, a part summaries name
   * (calls/given.ts), rather than a value related to it alone.
   */
  readonly itemsOfInputs: boolean;
  /** Whether a call of code it can't see may rely on separations (unseen/separation.ts). */
  readonly separates: boolean;
  /** How a value made holds a part. */
  readonly madePart: (at: At, made: OperationOf<'make'>['made'], part: MadePart) => void;
  /** An item `into` a cursor gives, which holds what it iterates. */
  readonly itemRead: (
    at: At,
    into: NodeId,
    cursor: { readonly cursor: NodeId; readonly iterated: readonly NodeId[] },
  ) => void;
  /**
   * What a callee writing `value` into a place given by `&` that a variable holds does to it: the
   * place's value holds it, transparent to the `handles` grain; at the `nodes` grain it is written
   * behind the place's value, as an unbounded value holds its items.
   */
  readonly placeWritten: (
    at: At,
    variable: NodeId,
    written: { readonly value: NodeId; readonly inside: boolean },
  ) => void;
  /** What a write of `value` into `place` does beyond what every grain does. */
  readonly written: (at: At, place: Place, value: NodeId) => void;
  /**
   * What a call reassigning a place given by `&` that lies behind a handle does beyond what every
   * grain does: at the `nodes` grain it writes that handle's state, as opening it does.
   */
  readonly heapPlaceReassigned: (at: At, holder: Holder) => void;
}

/** How a value made holds a part at the `handles` grain: behind a handle, else directly. */
function handleMadePart({ state }: At, made: OperationOf<'make'>['made'], part: MadePart): void {
  if (made.kind === 'handle') {
    state.reach.hold(part.into, part.part);
  } else if (made.kind !== 'function') {
    state.reach.contain(part.into, part.part);
  }
}

/** Each grain's policy (the banner). */
export const grainPolicies: Readonly<Record<Grain, GrainPolicy>> = {
  handles: {
    findsCycles: true,
    substitutesCallbacks: false,
    syncResultHoldsPlaces: true,
    itemsOfInputs: false,
    separates: true,
    madePart: handleMadePart,
    itemRead: ({ state }, into, { cursor }) => state.reach.readThrough(into, cursor),
    written: () => undefined,
    heapPlaceReassigned: () => undefined,
    placeWritten: (at, variable, { value }) =>
      changeValue(at, variable, { kind: 'mutation', from: value }),
  },
  nodes: {
    findsCycles: false,
    substitutesCallbacks: true,
    syncResultHoldsPlaces: false,
    itemsOfInputs: true,
    separates: false,
    madePart: (at, made, part) => nodeMadePart(at, made, part, handleMadePart),
    itemRead: nodeItemRead,
    written: nodeWrite,
    heapPlaceReassigned: (at, holder) => written(at, [holder.node], holder.type),
    placeWritten: ({ analysis, state }, variable, { value, inside }) =>
      analysis.link(state, { node: variable, exact: true }, value, inside),
  },
};
