/**
 * A function's analysis summed up over its inputs (design.md §5.3): what the functions calling it
 * apply instead of its body (../../summaries/summary.ts), one projection of its states onto what a
 * summary names.
 *
 * - **What a summary names** are its inputs and the parts of them it read (inputs.ts), each standing
 *   for itself: a pair of them related as the function ends that weren't as it started is an
 *   effect, two parts of one input among them, and one that comes to reach itself is an effect on
 *   itself: a value whose parts reach each other.
 * - **What a call gives,** its result and what its future settles with, relates to those, and may
 *   reach itself too: a tuple of a handle and what it holds.
 * - **Where its callers see it:** where it returns, and for an async function also where it waits
 *   or stops, since its caller runs on from its first wait with what it did so far.
 */

import type { FlowFunction, ValueId } from '../../../../surface/flow/flow-ir.ts';
import { type Input, inputKey, rootInput, sameInput } from '../../input.ts';
import { joinedValue } from '../../summaries/given-value.ts';
import { type Summary, summaryOf } from '../../summaries/summary.ts';
import {
  type Effect,
  effectKey,
  type GivenValue,
  type ResultRelation,
  relationKey,
  unrelatedValue,
} from '../../summaries/summary-items.ts';
import type { BodyAnalysis } from '../body.ts';
import type { FlowState, Given } from '../state/flow-state/facts.ts';
import { joinedStates } from '../state/flow-state/index.ts';
import type { NodeId } from '../state/node-numbering.ts';
import type { InputSlot, Nodes } from '../state/nodes.ts';
import type { ReachState } from '../state/reach-state/index.ts';
import { apart, type Candidate, candidatesIn } from './inputs.ts';

/** A state where the function returns, and the value it returns there. */
export interface Return {
  readonly state: FlowState;
  readonly value: ValueId | undefined;
}

/** The states a function's callers see: where it returns, and where an async one waits or stops. */
export interface Ends {
  readonly returns: readonly Return[];
  readonly seen: readonly FlowState[];
}

/** What the function does over its inputs, read off where its callers see it. */
export function summarize(
  analysis: BodyAnalysis,
  entry: FlowState,
  ends: Ends,
  isAsync: boolean,
): Summary {
  const { nodes } = analysis;
  const slots = nodes.inputs.filter((slot) => nodes.isTracked(slot.node));
  const { result, gives } = resultsOf(analysis, ends.returns, slots, isAsync);
  return summaryOf({
    effects: effectsOf(analysis, entry, [...ends.returns.map(({ state }) => state), ...ends.seen]),
    result,
    gives,
    requirements: [...analysis.requirements.values()],
    always: [...analysis.always.values()],
    callReach: isAsync ? callReachOf(analysis, slots, ends.seen) : [],
    leaks: [...analysis.leaks.values()],
    unseen: analysis.unseen,
    calls: [...analysis.calls.values()],
    reassigns: [...analysis.reassigns.values()],
    access: [...analysis.access.values()],
    conversions: [...analysis.conversions.values()],
    opens: [...analysis.opens.values()],
    writes: [...analysis.writes.values()],
    invocations: [...analysis.invocations.values()],
    lendsToAsync: [...analysis.lendsToAsync.values()],
    lendsToCalls: [...analysis.lendsToCalls.values()],
  });
}

/**
 * What an async call's future may come to reach: every input its frames hold at a wait, which,
 * since parameters live until the function ends, is every input; and, where a value of the frame
 * held it as it waited (`heldByFrame`), what a watching handle gave it (§16: a `deref()` result in a
 * local no `await` outlives is no hold) and, where a place is no holder (grains/policy.ts
 * `resultHoldsStorage`), a `&` parameter's value, held by something of the frame but the parameter.
 */
function callReachOf(
  { context, references, nodes }: BodyAnalysis,
  slots: readonly InputSlot[],
  seen: readonly FlowState[],
): readonly Input[] {
  const heldAtWait = (node: NodeId, holds: Holds) =>
    seen.some(({ reach }) =>
      reach.live().some((each) => each !== node && holds(reach, each, node)),
    );
  const byFrame = heldByFrame(nodes.flow);
  return slots
    .filter((slot) =>
      !context.policy.resultHoldsStorage && references.has(slot.value)
        ? heldAtWait(slot.value, byFrame)
        : slot.input.kind !== 'watched' || heldAtWait(slot.node, byFrame),
    )
    .map(({ input }) => input);
}

/** Whether `holder` may hold `node`, as `reach` relates them. */
type Holds = (reach: ReachState, holder: NodeId, node: NodeId) => boolean;

const holdsAny: Holds = (reach, holder, node) =>
  reach.reaches(holder, node) || reach.aliases(holder, node);

/**
 * Whether `holder` holds `node` as a value of `flow`'s frame, a variable or a temporary but no
 * capture: being it, or reaching it but through escaped state, which the caller sees itself.
 */
function heldByFrame(flow: FlowFunction): Holds {
  return (reach, holder, node) =>
    holder >= 0 &&
    holder < flow.values.length &&
    !flow.captures.includes(holder) &&
    (reach.aliases(holder, node) ||
      (reach.reaches(holder, node) &&
        !reach
          .reachedFrom(holder)
          .some((each) => reach.isEscaped(each) && holdsAny(reach, each, node))));
}

/**
 * The pairs of what the summary names that `states` relate and the function's start didn't: each
 * input and part of one reaching another on a branch of its own, or itself. An input reaching
 * itself through parts whose effects name them says no more than those: only one whose parts it
 * didn't read, or names whole (a recursive group's), comes to reach itself as a whole.
 */
function effectsOf(
  analysis: BodyAnalysis,
  entry: FlowState,
  states: readonly FlowState[],
): readonly Effect[] {
  if (states.length === 0) {
    return [];
  }
  const joined = joinedStates(analysis.nodes, states);
  const named = candidatesIn(analysis, joined);
  const rootNodes = new Map(
    analysis.nodes.inputs.map((slot) => [inputKey(slot.input), analysis.inputNodeOf(slot)]),
  );
  const rootOf = (input: Input): NodeId | undefined => rootNodes.get(inputKey(rootInput(input)));
  const effects = new Map<string, Effect>();
  for (const from of named) {
    for (const to of named) {
      const effect = effectOf(analysis, { entry, joined }, { from, to }, rootOf);
      if (effect !== undefined) {
        effects.set(effectKey(effect), effect);
      }
    }
  }
  const relatedWithin = new Set(
    [...effects.values()].flatMap(({ from, to }) =>
      from.kind === 'path' && rootOf(from) === rootOf(to) ? [rootOf(from)] : [],
    ),
  );
  return [...effects.values()].filter(
    ({ from, to }) =>
      !(from.kind !== 'path' && sameInput(from, to) && relatedWithin.has(rootOf(from))),
  );
}

/**
 * What `from` came to reach of `to` by `joined` that it didn't at `entry`, if anything; by types
 * alone where every way it does is (`byTypes`, ../state/reach-state/via.ts).
 */
function effectOf(
  analysis: BodyAnalysis,
  { entry, joined }: { readonly entry: FlowState; readonly joined: FlowState },
  { from, to }: { readonly from: Candidate; readonly to: Candidate },
  rootOf: (input: Input) => NodeId | undefined,
): Effect | undefined {
  const { reach } = joined;
  if (from.node === to.node) {
    // No input reaches itself as given: one that does now holds parts reaching each other.
    return reach.reaches(from.node, from.node)
      ? { from: from.input, to: from.input, inside: false, lands: 'behind', byTypes: false }
      : undefined;
  }
  // Parts of one input start apart; inputs related as given relate their parts as given too.
  const [fromRoot, toRoot] = [rootOf(from.input), rootOf(to.input)];
  if (
    !apart(from.input, to.input) ||
    (fromRoot !== undefined &&
      toRoot !== undefined &&
      fromRoot !== toRoot &&
      related(entry, fromRoot, toRoot))
  ) {
    return undefined;
  }
  const typed = (node: NodeId) => reach.heldByTypes(from.node, node);
  const effect = (inside: boolean, lands: Effect['lands'], byTypes: boolean): Effect => ({
    from: from.input,
    to: to.input,
    inside,
    lands,
    byTypes,
  });
  // A reference parameter is its caller's place: a value it holds that may be `to` holds `to`.
  if (analysis.references.has(from.node) && reach.aliases(from.node, to.node)) {
    return effect(false, 'in', typed(to.node));
  }
  if (reach.reaches(from.node, to.node)) {
    return effect(false, 'behind', typed(to.node));
  }
  // `from` comes to reach what `to` holds: something read out of it, or sharing with it.
  const carried = reach.reachedFrom(from.node).filter((node) => reach.carriedBy(node, to.node));
  return carried.length > 0 ? effect(true, 'behind', carried.every(typed)) : undefined;
}

/**
 * How what the function returns relates to its inputs, and whether it reaches itself: a plain
 * function's result, and what a future it returns settles with; an async function's result is
 * what its future settles with.
 */
function resultsOf(
  analysis: BodyAnalysis,
  exits: readonly Return[],
  slots: readonly InputSlot[],
  isAsync: boolean,
): { readonly result: GivenValue; readonly gives: GivenValue } {
  const result = new Map<string, ResultRelation>();
  const gives = new Map<string, ResultRelation>();
  const returned = exits.filter(
    (exit): exit is Return & { readonly value: ValueId } =>
      exit.value !== undefined && exit.state.reach.isLive(exit.value),
  );
  const noted = (into: Map<string, ResultRelation>, relations: readonly ResultRelation[]) => {
    for (const relation of relations) {
      into.set(relationKey(relation), relation);
    }
  };
  for (const { state, value } of returned) {
    for (const { input, node } of slots.map((slot) => ({
      ...slot,
      node: analysis.inputNodeOf(slot),
    }))) {
      noted(
        isAsync ? gives : result,
        resultRelations(state, value, node).map((relation) =>
          readOfState(state, value, { input, relation }),
        ),
      );
      const settled = isAsync ? [] : (state.gives.get(value)?.relations ?? []);
      noted(
        gives,
        settled.flatMap((each) =>
          givenRelations(state, each, node).map((relation) => ({ input, relation })),
        ),
      );
    }
  }
  const selfReaching = returned.some(({ state, value }) => state.reach.reaches(value, value));
  const settlesSelfReaching = returned.some(
    ({ state, value }) => state.gives.get(value)?.reachesItself === true,
  );
  return {
    result: {
      relations: [...result.values()],
      reachesItself: !isAsync && selfReaching,
      ...(isAsync ? {} : insideGiven(analysis, returned, slots)),
    },
    gives: {
      relations: [...gives.values()],
      reachesItself: isAsync ? selfReaching : settlesSelfReaching,
    },
  };
}

/**
 * `relation`, of the returned `value`, marked as a read of state (`ResultRelation.ofState`) where
 * the value shares a node with state and the input reaches it: it was read out of that input's
 * state, behind a handle it is or holds.
 */
function readOfState(state: FlowState, value: ValueId, relation: ResultRelation): ResultRelation {
  return relation.relation === 'reachedBy' && state.stateShares.has(value)
    ? { ...relation, ofState: true }
    : relation;
}

/** What the returned value's parts apart and items say beyond its relations (`GivenValue`). */
function insideGiven(
  analysis: BodyAnalysis,
  returned: readonly (Return & { readonly value: ValueId })[],
  slots: readonly InputSlot[],
): Pick<GivenValue, 'parts' | 'items'> {
  const parts = partsGiven(analysis, returned, slots);
  const items = itemsGiven(analysis, returned, slots);
  return {
    ...(parts === undefined ? {} : { parts }),
    ...(items === undefined ? {} : { items }),
  };
}

/**
 * How each part of what the function returns relates to each input, where every return gives its
 * parts apart (`partsApartOf`), each part what any return gives there (`joinedValue`); none where
 * any return gives a value whose parts aren't known, or two parts holding one node no input
 * relates to (`shareMadeHere`), which relations to the inputs can't say.
 */
function partsGiven(
  analysis: BodyAnalysis,
  returned: readonly (Return & { readonly value: ValueId })[],
  slots: readonly InputSlot[],
): ReadonlyMap<string, GivenValue> | undefined {
  const byReturn = returned.map(({ state, value }): GivenValue => {
    const parts = partsApartOf(analysis.nodes, state, value);
    if (shareMadeHere(analysis, state, [...parts.values()], slots)) {
      return unrelatedValue;
    }
    const values = [...parts].map(([key, node]): [string, GivenValue] => [
      key,
      {
        relations: slots.flatMap((slot) =>
          resultRelations(state, node, analysis.inputNodeOf(slot)).map((relation) => ({
            input: slot.input,
            relation,
          })),
        ),
        reachesItself: false,
      },
    ]);
    return { ...unrelatedValue, ...(parts.size === 0 ? {} : { parts: new Map(values) }) };
  });
  return byReturn.length === 0 ? undefined : joinedValue(byReturn).parts;
}

/**
 * How what the returned value holds behind its node relates to each input, at the `nodes` grain:
 * each relation of a node it reaches (`GivenValue.items`), and `reachedBy` for an input sharing a
 * node with it that it doesn't hold, as one does that keeps an item read out of it, whose own node
 * has ended. None where no item relates to an input.
 */
function itemsGiven(
  analysis: BodyAnalysis,
  returned: readonly (Return & { readonly value: ValueId })[],
  slots: readonly InputSlot[],
): GivenValue | undefined {
  if (!analysis.context.policy.itemsOfInputs) {
    return undefined;
  }
  const items = new Map<string, ResultRelation>();
  for (const { state, value } of returned) {
    const reached = state.reach.reachedFrom(value).filter((node) => node !== value);
    for (const slot of slots) {
      const input = analysis.inputNodeOf(slot);
      const itemRelations = reached.flatMap((node) => resultRelations(state, node, input));
      const reachingOwn =
        state.reach.shares(input, value) &&
        !state.reach.reaches(value, input) &&
        !state.reach.aliases(value, input);
      for (const relation of reachingOwn
        ? [...itemRelations, 'reachedBy' as const]
        : itemRelations) {
        const toInput = { input: slot.input, relation };
        items.set(relationKey(toInput), toInput);
      }
    }
  }
  return items.size === 0 ? undefined : { relations: [...items.values()], reachesItself: false };
}

/**
 * Whether two of `parts` hold or reach one node no input is, holds or reaches: a caller relating
 * each part to the inputs alone would hold them apart.
 */
function shareMadeHere(
  analysis: BodyAnalysis,
  state: FlowState,
  parts: readonly NodeId[],
  slots: readonly InputSlot[],
): boolean {
  const inputs = slots.map((slot) => analysis.inputNodeOf(slot));
  const ofInputs = (node: NodeId) =>
    inputs.some(
      (input) =>
        input === node || state.reach.aliases(input, node) || state.reach.reaches(input, node),
    );
  const held = (part: NodeId) =>
    new Set([part, ...state.reach.aliasesOf(part), ...state.reach.reachedFrom(part)]);
  return parts.some((first, index) => {
    const ofFirst = held(first);
    return parts
      .slice(index + 1)
      .some((second) => [...held(second)].some((node) => ofFirst.has(node) && !ofInputs(node)));
  });
}

function related(state: FlowState, first: NodeId, second: NodeId): boolean {
  return state.reach.reaches(first, second) || state.reach.shares(first, second);
}

/**
 * How a future's value relates to the input `node`, from how it relates to `given.node`: as that
 * node does, where it is the input or one with it, or within what the input reaches.
 */
function givenRelations(
  state: FlowState,
  given: Given,
  node: NodeId,
): readonly ResultRelation['relation'][] {
  if (given.node === node || state.reach.aliases(given.node, node)) {
    return [given.relation];
  }
  if (state.reach.reaches(node, given.node)) {
    return [given.relation === 'movedFrom' ? 'movedFrom' : 'reachedBy'];
  }
  if (state.reach.reaches(given.node, node)) {
    return given.relation === 'reachedBy' ? ['shares'] : ['reaches'];
  }
  return state.reach.shares(given.node, node) ? ['shares'] : [];
}

/**
 * How the value `value` relates to the input `node`: each relation that may hold. One moved out of
 * the input, or out of what it reaches, is moved from it rather than reached by it.
 */
export function resultRelations(
  state: FlowState,
  value: NodeId,
  node: NodeId,
): readonly ResultRelation['relation'][] {
  const relations: ResultRelation['relation'][] = [];
  if (state.reach.aliases(value, node)) {
    relations.push('aliases');
  }
  if (state.reach.reaches(value, node)) {
    relations.push('reaches');
  }
  if (isMovedOut(state, value, node)) {
    relations.push('movedFrom');
  } else if (state.reach.reaches(node, value)) {
    relations.push('reachedBy');
  }
  if (relations.length === 0 && state.reach.shares(value, node)) {
    relations.push('shares');
  }
  return relations;
}

/** Whether `value` was moved out of the input `node`, or out of what it holds or reaches. */
function isMovedOut(state: FlowState, value: NodeId, node: NodeId): boolean {
  return state.reach
    .movedOutOf(value)
    .some(
      (whole) =>
        whole === node || state.reach.aliases(whole, node) || state.reach.reaches(node, whole),
    );
}

/**
 * The parts of `value` standing as path nodes of it in `state`, by key (`Nodes.partKey`): the parts
 * of a tuple or struct made here (operations.ts), or ones read of it.
 */
function partsApartOf(nodes: Nodes, state: FlowState, value: NodeId): ReadonlyMap<string, NodeId> {
  return new Map(
    nodes.pathsFrom(value).flatMap((node): (readonly [string, NodeId])[] => {
      const path = nodes.pathOf(node);
      return path?.kind === 'part' && path.part.kind === 'step' && state.reach.isLive(node)
        ? [[nodes.partKey(path.part), node]]
        : [];
    }),
  );
}
