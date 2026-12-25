/**
 * What an analysis does differently at each grain (type-facts/reach.ts), chosen once per run
 * (grain-run.ts) and read by the operations, calls and findings it changes: the `handles` grain
 * finds cycles, the `nodes` grain sums up what copies read (proposal 25B, rule 5).
 *
 * - **Findings:** only the `handles` grain checks writes for cycles, lifts requirements to its
 *   callers and reports; the `nodes` grain records openings, writes and moves instead
 *   (nodes.ts, ../callers/inputs.ts), which no `handles` analysis ever does, and each node its
 *   operations open with its holders there, for the copy demands (../copy-openings/index.ts).
 * - **Lends:** the `nodes` grain sums up what a function does with its `&` parameters' places
 *   (calls/lends.ts).
 * - **Values made and read:** an unbounded value is transparent to the `handles` grain, a node of
 *   its own to the `nodes` grain (nodes.ts).
 * - **A sync call's result** holds of a place given by `&` what owns it at the `handles` grain, as
 *   an async call's does at both; at the `nodes` grain only what its summary says.
 *
 * Callbacks are substituted alike at both grains (calls/callbacks/invocations.ts), and what code it
 * can't see may keep follows from what a node is at each (type-facts/reach.ts `nodesAreValues`).
 */

import type { Operation, OperationOf, Place } from '../../../../surface/flow/flow-ir.ts';
import type { Effect } from '../../summaries/summary-items.ts';
import type { Grain } from '../../type-facts/reach.ts';
import type { At } from '../state/bindings.ts';
import type { NodeId } from '../state/node-numbering.ts';
import type { Via } from '../state/reach-state/via.ts';
import { changeValue } from '../state/value-change.ts';
import {
  type MadePart,
  nodeItemRead,
  nodeMadePart,
  nodeOrigins,
  nodeReassigned,
  nodeWitnessResult,
  nodeWrite,
  sharedWithState,
} from './nodes.ts';

/** What an analysis does at one grain (the banner). */
export interface GrainPolicy {
  /** Whether it finds cycles: checks writes, lifts requirements and separations, reports. */
  readonly findsCycles: boolean;
  /**
   * Whether it records what its operations open, for the copy demands (../copy-openings/index.ts).
   */
  readonly recordsCopies: boolean;
  /** Whether it sums up what it does with its `&` parameters' places (calls/lends.ts). */
  readonly sumsLends: boolean;
  /**
   * Whether a call's result, an async call's future among them, holds the storage it reaches: what
   * owns each place it was given by `&`, and, for a future, the transients its frames may reach
   * (§16). Storage holds no second time what is in it: only the `handles` grain, which follows
   * references, says so; at the `nodes` grain a future holds what its frames hold of a place's
   * value at a wait (../callers/summarize.ts `callReachOf`), and no transient's value.
   */
  readonly resultHoldsStorage: boolean;
  /**
   * Whether code run at the body's own wait relates two of its inputs, or values one with an input,
   * by their types (../unseen/index.ts `closeOver`): the `handles` grain does, a write of the body's
   * own may close a cycle through them past it; the `nodes` grain leaves them to its callers, which
   * relate at their waits what they gave as its escape there says, so no guess by types becomes an
   * effect its callers apply.
   */
  readonly relatesInputsAtWaits: boolean;
  /**
   * Whether a value a call gives read through an input is that input's item, a part summaries name
   * (calls/given.ts), rather than a value related to it alone.
   */
  readonly itemsOfInputs: boolean;
  /** How a value made holds a part. */
  readonly madePart: (at: At, made: OperationOf<'make'>['made'], part: MadePart) => void;
  /** An item `into` a cursor gives, which holds what it iterates. */
  readonly itemRead: (
    at: At,
    into: NodeId,
    cursor: { readonly cursor: NodeId; readonly iterated: readonly NodeId[] },
  ) => void;
  /**
   * What a callee writing `value` into a place given by `&` that a variable holds, or its cell,
   * does to it: the place's value holds it, transparent to the `handles` grain; at the `nodes` grain
   * it lands where the callee's effect says, in the place's value or behind it, as an unbounded
   * value holds its items; it holds none of `apart` (ReachState.link).
   */
  readonly placeWritten: (
    at: At,
    variable: NodeId,
    written: {
      readonly value: NodeId;
      readonly inside: boolean;
      readonly apart?: ReadonlySet<NodeId>;
      readonly lands: Effect['lands'];
      readonly via?: Via;
    },
  ) => void;
  /** What a write of `value` into `place` does beyond what every grain does. */
  readonly written: (at: At, place: Place, value: NodeId) => void;
  /** What a callee keeping `value` in state, behind a handle, does beyond what every grain does. */
  readonly keptInState: (at: At, value: NodeId) => void;
  /** What a callee reassigning `place`, given by `&`, does beyond what every grain does. */
  readonly reassigned: (at: At, place: Place) => void;
  /**
   * What a call through a requirement only an instantiation names the witness of gives, beyond
   * what every grain does: `into`, of code given `given` (nodes.ts `nodeWitnessResult`).
   */
  readonly witnessResult: (at: At, into: NodeId, given: readonly NodeId[]) => void;
  /** Where an operation's value came from, for the copy demands (nodes.ts `nodeOrigins`). */
  readonly origins: (at: At, operation: Operation) => void;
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
    recordsCopies: false,
    sumsLends: false,
    resultHoldsStorage: true,
    relatesInputsAtWaits: true,
    itemsOfInputs: false,
    madePart: handleMadePart,
    itemRead: ({ state }, into, { cursor }) => state.reach.readThrough(into, cursor),
    written: () => undefined,
    keptInState: () => undefined,
    reassigned: () => undefined,
    witnessResult: () => undefined,
    origins: () => undefined,
    placeWritten: (at, variable, { value }) =>
      changeValue(at, variable, { kind: 'mutation', from: value }),
  },
  nodes: {
    findsCycles: false,
    recordsCopies: true,
    sumsLends: true,
    resultHoldsStorage: false,
    relatesInputsAtWaits: false,
    itemsOfInputs: true,
    madePart: (at, made, part) => nodeMadePart(at, made, part, handleMadePart),
    itemRead: nodeItemRead,
    written: nodeWrite,
    keptInState: sharedWithState,
    reassigned: nodeReassigned,
    witnessResult: nodeWitnessResult,
    origins: nodeOrigins,
    placeWritten: (at, variable, written) =>
      written.lands === 'in'
        ? changeValue(at, variable, { kind: 'mutation', from: written.value })
        : at.analysis.link(at.state, { node: variable, exact: true }, written.value, written),
  },
};
