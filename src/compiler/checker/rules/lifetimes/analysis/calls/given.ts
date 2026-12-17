/**
 * What a call gives (design.md §5.3): its result and what a future it gives settles with, each
 * related to the nodes the call was given as its callee's summary relates them to its inputs.
 *
 * - **A default** a call leaves out gives a value of the call's own, related to what the call bound
 *   before it as the default's value relates to the parameters before it, and ended with the call.
 * - **What a watching handle may give** (`deref`) is any value of a type it watches, anywhere: the
 *   function's own node for it relates to nothing, so its callers see only what came to hold such
 *   a value, and each use makes a value of it relating to each value live as the declaration
 *   graph lets their types (`watchedValue`), ended after that use.
 */

import { transientsOf } from '../../../../surface/flow/flow-graph.ts';
import type { OperationOf, Part } from '../../../../surface/flow/flow-ir.ts';
import { type Input, inputKey } from '../../input.ts';
import type { Summary } from '../../summaries/summary.ts';
import type { GivenValue, ResultRelation } from '../../summaries/summary-items.ts';
import { anyReach } from '../../type-facts/reach.ts';
import { inputItem } from '../grains/nodes.ts';
import { type At, type Bindings, type Bound, boundIn, ownedBy } from '../state/bindings.ts';
import type { Given, Settled } from '../state/flow-state/facts.ts';
import type { NodeId } from '../state/node-numbering.ts';
import type { ReachState } from '../state/reach-state/index.ts';
import type { Via } from '../state/reach-state/via.ts';
import { relateByTypes } from '../unseen/index.ts';
import { calleesOf, type Instantiation } from './composition.ts';

type CallOperation = OperationOf<'call'>;

/**
 * The call's result, related to what it was given as the summary says; where its grain says so,
 * to what owns each place it was given by `&`, which it may keep, as a future an async call it
 * makes does; an async call's future to what its call may come to reach, and, where its grain
 * says so, to every transient its call may reach, which its frames keep while it waits (§7.1); and, for a future, what it settles with (`heldByResult`).
 */
export function giveResult(
  at: At,
  made: { readonly into: NodeId; readonly isAsync: boolean; readonly instance?: Instantiation },
  summary: Summary,
  {
    bound,
    places,
  }: { readonly bound: (input: Input) => Bound; readonly places: readonly NodeId[] },
): void {
  const { into } = made;
  const { analysis, state } = at;
  if (!analysis.nodes.isTracked(into)) {
    return;
  }
  const bind = (value: GivenValue): Settled => ({
    relations: value.relations.flatMap(({ input, relation }) =>
      bound(input).nodes.map((node) => ({ node, relation })),
    ),
    reachesItself: value.reachesItself,
  });
  const { result } = summary;
  // A `clone` shares with what it was cloned from through the value it gives (rule 2).
  const { instance } = made;
  const cloned = instance?.kind === 'call' && analysis.context.isClone(instance.call.function);
  const via: Via = cloned
    ? { clones: new Set([into]), cells: new Set(), byTypes: false }
    : undefined;
  giveValue(at, into, immediateResult(at, result, bound), via);
  givePartsApart(at, into, result, bound);
  giveItems(at, into, result, bound);
  for (const node of heldByResult(at, made, { summary, bound, places })) {
    relate(at, into, { node, relation: 'reaches' });
  }
  const { gives } = summary;
  if (gives.relations.length > 0 || gives.reachesItself) {
    const settled = bind(gives);
    // A closure can end before its future settles: the future keeps its own node for each path
    // it settles related to, independently of what the future holds.
    const relations = settled.relations.map((given) =>
      analysis.nodes.pathOf(given.node) === undefined ? given : relatedSlot(at, into, given),
    );
    state.gives.set(into, { ...settled, relations });
  }
}

/**
 * The parts of `into` its callee's summary relates apart (`GivenValue.parts`), each as it says,
 * for a read of one to relate so (proposal 25B, S1).
 */
function givePartsApart(
  at: At,
  into: NodeId,
  { parts }: GivenValue,
  bound: (input: Input) => Bound,
): void {
  if (parts === undefined) {
    return;
  }
  const settled = [...parts].map(([key, part]): [string, Settled] => {
    // Read after the call, a part relates to what the call was given, which may end first.
    const given = immediateResult(at, part, bound);
    return [
      key,
      { ...given, relations: given.relations.map((each) => relatedSlot(at, into, each)) },
    ];
  });
  at.state.parts.set(into, new Map(settled));
}

/**
 * What a call's result holds beside what its summary relates it to: the storage it was given
 * (grains/policy.ts `resultHoldsStorage`), and, for a future, what its frames hold while it waits.
 */
function heldByResult(
  { analysis }: At,
  made: { readonly isAsync: boolean; readonly instance?: Instantiation },
  {
    summary,
    bound,
    places,
  }: {
    readonly summary: Summary;
    readonly bound: (input: Input) => Bound;
    readonly places: readonly NodeId[];
  },
): readonly NodeId[] {
  const { resultHoldsStorage } = analysis.context.policy;
  const storage = (owner: Bound['owner']) => (resultHoldsStorage ? ownedBy(owner) : []);
  const frames = made.isAsync
    ? [...summary.callReach, ...(resultHoldsStorage ? transientsReached(analysis, made) : [])]
    : [];
  return [
    ...(resultHoldsStorage ? places : []),
    ...frames.flatMap((input) => {
      const { nodes, owner } = bound(input);
      return [...nodes, ...storage(owner)];
    }),
  ];
}

/**
 * The transients (§7.1) a future `made` gives may hold while it waits: those visible where its
 * execution starts, the calling code's own, and those its callee may reach through the functions
 * it calls; every one of the program's where the callee is unknown.
 */
function transientsReached(
  analysis: At['analysis'],
  { instance }: { readonly instance?: Instantiation },
): readonly Input[] {
  const { context, nodes } = analysis;
  const declared = new Set(transientsOf(nodes.flow));
  const visible = nodes.inputs.flatMap(({ input, value }) =>
    input.kind === 'global' && declared.has(value) ? [input] : [],
  );
  return instance === undefined || instance.kind === 'body'
    ? context.transients()
    : [...visible, ...calleesOf(instance).flatMap((callee) => context.transientsReachedBy(callee))];
}

/**
 * What `into` holds behind its node, where its callee's summary relates it (`GivenValue.items`): an
 * item node `into` holds, related as the summary says, so what reads an item reads what holds it.
 */
function giveItems(
  at: At,
  into: NodeId,
  { items }: GivenValue,
  bound: (input: Input) => Bound,
): void {
  const { nodes, context } = at.analysis;
  // An unbounded node holds its type arguments' values behind it: where none is tracked, nothing.
  const type = nodes.typeOf(into);
  const holdsNone =
    type?.kind === 'nominal' && type.arguments.every((each) => !context.facts.tracked(each));
  if (items === undefined || holdsNone) {
    return;
  }
  const item = nodes.path(into, { kind: 'item' }, undefined);
  giveValue(at, item, immediateResult(at, items, bound));
  at.state.reach.hold(into, item);
}

/**
 * Reads `part` of `from` where a call gave it apart (`givePartsApart`): related as the call said,
 * and held by the whole, as its variable names it, but not as the whole's other parts relate.
 * Whether it was given so.
 */
export function readGivenPart(
  at: At,
  { into, from, part }: { readonly into: NodeId; readonly from: NodeId; readonly part: Part },
): boolean {
  const { analysis, state } = at;
  const apart = state.parts.get(from)?.get(analysis.nodes.partKey(part));
  if (apart === undefined) {
    return false;
  }
  giveValue(at, into, apart);
  for (const whole of new Set([from, analysis.canonOf(state, from) ?? from])) {
    state.reach.addAlias(into, whole);
    state.reach.addWhole(into, whole);
  }
  return true;
}

/** `given`, its node standing as a node `into` keeps for it (a related slot, paths.ts). */
function relatedSlot({ analysis, state }: At, into: NodeId, given: Given): Given {
  const { nodes } = analysis;
  const slot = nodes.path(into, { kind: 'related', source: given.node }, nodes.typeOf(given.node));
  state.reach.copy(slot, given.node);
  return { ...given, node: slot };
}

/** The immediate result can read an exact captured cell as it stands after the call's effects. */
function immediateResult(
  { analysis, state }: At,
  value: GivenValue,
  bound: (input: Input) => Bound,
): Settled {
  // A captured cell has a single current value. A return reached through that cell may be
  // anything in or below its current contents, even while earlier values remain weakly related.
  const relations = value.relations.flatMap(({ input, relation }): readonly Given[] =>
    bound(input).nodes.flatMap((node): readonly Given[] => {
      const content =
        input.kind === 'cell' && relation === 'reachedBy'
          ? analysis.nodes
              .pathsFrom(node)
              .find(
                (path) =>
                  analysis.nodes.pathOf(path)?.part.kind === 'behind' && state.reach.isLive(path),
              )
          : undefined;
      return content === undefined
        ? [{ node, relation }]
        : [
            { node: content, relation: 'aliases' },
            { node: content, relation: 'reachedBy' },
          ];
    }),
  );
  return { reachesItself: value.reachesItself, relations };
}

/**
 * `bindings`, with each parameter `operation`'s call leaves to its default bound to a value of the
 * call's own (`Nodes.defaultOf`), in parameter order, so a default may relate to one before it.
 */
export function withDefaults(at: At, operation: CallOperation, bindings: Bindings): Bindings {
  const { analysis } = at;
  const { call } = operation;
  const all = new Map(bindings);
  call.binding.forEach((source, index) => {
    if (source.kind !== 'default') {
      return;
    }
    const value = analysis.context.defaultResult(call.function, index);
    const type = analysis.context.parametersOf(call.function)[index]?.type;
    const node = analysis.nodes.defaultOf(operation, index, type);
    giveValue(at, node, {
      relations: value.relations.flatMap(({ input, relation }) =>
        boundIn(at, all, input).nodes.map((each) => ({ node: each, relation })),
      ),
      reachesItself: value.reachesItself,
    });
    all.set(inputKey({ kind: 'parameter', index }), { nodes: [node], owner: undefined });
  });
  return all;
}

/** `into` given afresh as `settled` says: a call's result, a future's value, a default's. */
export function giveValue(at: At, into: NodeId, settled: Settled, via?: Via): void {
  at.state.reach.fresh(into);
  for (const given of settled.relations) {
    relate(at, into, given, via);
  }
  if (settled.reachesItself) {
    at.state.reach.addReach(into, into);
  }
}

/**
 * How a result relates to a node it was given, by the relation the summary names; a share through
 * the `clone`s that gave `via`, where a `clone` gives it.
 */
const relating: Readonly<
  Record<
    ResultRelation['relation'],
    (reach: ReachState, into: NodeId, node: NodeId, via: Via) => void
  >
> = {
  reaches: (reach, into, node) => reach.hold(into, node),
  reachedBy: (reach, into, node) => reach.readThrough(into, node),
  aliases: (reach, into, node) => reach.contain(into, node),
  shares: (reach, into, node, via) => reach.share(into, node, via),
  movedFrom: (reach, into, node) => reach.readMovedOut(into, node),
};

/** Relates a result `into` to `node` as the callee's result relates to its input. */
function relate(at: At, into: NodeId, { node, relation }: Given, via?: Via): void {
  const { state } = at;
  if (into === node || !state.reach.isLive(node)) {
    return;
  }
  const item =
    relation === 'reachedBy' && at.analysis.context.policy.itemsOfInputs
      ? inputItem(at, node, into)
      : undefined;
  if (item !== undefined) {
    state.reach.contain(into, item);
    return;
  }
  // `into` is given afresh: it may neither reach nor be reached by what a watching handle gives.
  withWatched(at, node, (value) => relating[relation](state.reach, into, value, via), into);
}

/**
 * Runs `use` on `node`, or, where it is what a watching handle may give, on a value of it made for
 * that use alone: escaped, relating to each value live but `fresh` as the declaration graph lets
 * their types (../unseen/index.ts), and one with the function's own node for it, so what comes to
 * hold it holds that.
 */
export function withWatched(
  at: At,
  node: NodeId,
  use: (value: NodeId) => void,
  fresh?: NodeId,
): void {
  const { analysis, state } = at;
  if (!analysis.nodes.isWatched(node)) {
    use(node);
    return;
  }
  const value = analysis.nodes.watchedValue();
  state.reach.fresh(value);
  state.reach.markEscaped(value);
  // What it gives was handed to code nobody sees (a watching handle's maker leaks it,
  // ../../summaries/declaration-summaries.ts `watchedParameters`), so only what escaped may be it.
  const related = state.reach
    .live()
    .filter((live) => ![value, node, fresh].includes(live) && state.reach.isEscaped(live));
  for (const each of related) {
    relateByTypes(state, [value, anyReach], [each, analysis.nodes.reachOf(each)]);
  }
  state.reach.addAlias(value, node);
  use(value);
  state.reach.kill(value);
}
