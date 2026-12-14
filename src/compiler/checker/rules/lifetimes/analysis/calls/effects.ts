/**
 * What a call's summary does where it is applied (design.md §5.7): each effect relates what its
 * inputs are bound to, a write into a holder never keeping the wholes a part was read out of
 * (`partWholes`), and code the callee runs unseen may only read what fills its plain parameters
 * at a grain trusting words (proposal 25B, rule 5). Both a call's summary and a closure called back
 * apply it alike.
 */

import type { FunctionDeclaration } from '../../../../../syntax/declarations/functions.ts';
import { type Input, isBehind, sameInput } from '../../input.ts';
import type { Summary } from '../../summaries/summary.ts';
import type { Effect } from '../../summaries/summary-items.ts';
import { partWholes } from '../callers/inputs.ts';
import type { At, Bound } from '../state/bindings.ts';
import type { NodeId } from '../state/node-numbering.ts';
import { isParameterPart } from '../state/paths.ts';
import { byTypes } from '../state/reach-state/via.ts';
import { mayReassign } from '../state/value-change.ts';
import { noteUnseenOpenings, type UnseenCall } from '../unseen/index.ts';
import type { Instantiation } from './composition.ts';
import { withWatched } from './given.ts';
import { readOnlyPositions } from './unseen-given.ts';

/**
 * The parameters the code a call's callee runs unseen may only read what fills (unseen-given.ts):
 * a function's own; for members' witnesses, those every member's takes so.
 */
export function plainParametersOf(at: At, instance: Instantiation): ReadonlySet<number> {
  const callees = calleesOf(instance);
  const each = callees.map((callee) =>
    readOnlyPositions(
      at,
      at.analysis.context.parametersOf(callee).map(({ passing }) => passing),
    ),
  );
  const [first = new Set<number>(), ...others] = each;
  return new Set([...first].filter((index) => others.every((positions) => positions.has(index))));
}

/** The functions an instantiation calls: none for a body's own. */
function calleesOf(instance: Instantiation): readonly FunctionDeclaration[] {
  switch (instance.kind) {
    case 'call':
      return [instance.call.function];
    case 'members':
      return instance.calls.map(({ function: callee }) => callee);
    default:
      return [];
  }
}

/** What `summary` does to what its inputs are bound to: its effects, leaks and unseen code. */
export function applyEffects(
  at: At,
  summary: Summary,
  bound: (input: Input) => Bound,
  plain: ReadonlySet<number> = new Set(),
): void {
  const unseen = summary.unseen ? unseenCallOf(summary, bound, plain) : undefined;
  if (unseen !== undefined) {
    // What it opens is opened past the holders there before the call, not those it makes.
    noteUnseenOpenings(at.analysis, at.state, unseen);
  }
  for (const input of summary.reassigns) {
    mayReassign(at, bound(input));
  }
  for (const effect of summary.effects) {
    const from = bound(effect.from);
    if (sameInput(effect.from, effect.to)) {
      reachesItself(at, from);
    } else {
      for (const value of bound(effect.to).nodes) {
        withWatched(at, value, (each) => written(at, from, each, effect));
        keptInState(at, effect, value);
      }
    }
  }
  for (const node of summary.leaks.flatMap((input) => bound(input).nodes)) {
    at.analysis.leak(at.state, node);
  }
  if (unseen !== undefined) {
    at.analysis.runUnseen(at.state, { ...unseen, openingsNoted: true });
  }
}

/** The code nobody sees `summary` runs: what it may reach, and what of that it may only read. */
function unseenCallOf(
  summary: Summary,
  bound: (input: Input) => Bound,
  plain: ReadonlySet<number>,
): UnseenCall {
  const given = summary.access.flatMap((input) => bound(input).nodes);
  const readOnly = summary.access
    .filter((input) => isParameterPart(input, (index) => plain.has(index)))
    .flatMap((input) => bound(input).nodes);
  return { given, readOnly, unseen: true };
}

/**
 * A callee keeping `value` whole behind a handle puts its node in state (grains/policy.ts
 * `keptInState`); keeping only what it reaches, none of its node.
 */
function keptInState(at: At, { from, inside }: Effect, value: NodeId): void {
  if (isBehind(from) && !inside) {
    at.analysis.context.policy.keptInState(at, value);
  }
}

/**
 * What `bound` is comes to reach itself, its parts each other: each node it was given, and the
 * variable a place it was given by `&` is; a heap place's holder reaches it already.
 */
function reachesItself({ analysis, state }: At, bound: Bound): void {
  const variable =
    bound.owner === undefined || bound.owner.kind === 'heap' ? [] : [bound.owner.variable];
  for (const node of [...bound.nodes, ...variable]) {
    const apart = partWholes(analysis.nodes, state, node);
    analysis.link(state, { node, exact: true }, node, { inside: false, apart });
  }
}

/** `value` comes to be reached from what `holder` is bound to, landing as `effect` says, by types where it is. */
function written(
  at: At,
  holder: Bound,
  value: NodeId,
  { inside, lands, byTypes: typed }: Pick<Effect, 'inside' | 'lands' | 'byTypes'>,
): void {
  const { analysis, state } = at;
  const { owner } = holder;
  const apart = partWholes(analysis.nodes, state, value);
  const via = typed ? byTypes : undefined;
  const { placeWritten } = analysis.context.policy;
  if (owner === undefined) {
    for (const node of holder.nodes) {
      analysis.link(state, { node, exact: true }, value, { inside, apart, via });
    }
  } else if (owner.kind === 'heap') {
    analysis.link(state, owner.holder, value, { inside, apart, via });
    for (const place of inside ? [] : holder.nodes) {
      if (place !== owner.holder.node && owner.holder.exact) {
        placeWritten(at, place, { value, inside, apart, lands, via });
        placeReaches(at, place, value);
      }
    }
  } else {
    placeWritten(at, owner.variable, { value, inside, apart, lands, via });
  }
}

/**
 * After a callee's effect keeps `value` in a place a variable's own cell holds, a function value
 * there reaches it, as a closure reaches what it captured, never being it.
 */
function placeReaches(at: At, place: NodeId, value: NodeId): void {
  if (at.analysis.nodes.typeOf(place)?.kind === 'function') {
    at.state.reach.hold(place, value);
  }
}
