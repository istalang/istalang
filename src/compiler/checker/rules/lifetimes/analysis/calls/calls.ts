/**
 * A call, as its callee's summary says (design.md §5.3–§5.5): its requirements checked where the
 * caller's state can decide them and lifted where its own inputs would, its effects and leaks
 * applied, and what it gives related to what it was given (given.ts). What it binds is
 * ../state/bindings.ts's.
 *
 * - **Witnesses** a generic callee is given run, at the `nodes` grain, as its summary's invocations
 *   of them say (substituted-invocations.ts). At the `handles` grain they are called with what its
 *   body passes them, which the caller doesn't see, so each witness's requirements are checked
 *   against the declaration graph for any values of its parameters' types.
 * - **Code nobody sees** (an unknown function value, a call through `any` or a requirement): what
 *   it is given escapes, it runs as unseen code, and its result may be anything escaped.
 */

import type { FunctionDeclaration } from '../../../../../syntax/declarations/functions.ts';
import type { NodeOf } from '../../../../../syntax/tree/node.ts';
import {
  allWitnessCalls,
  type FunctionCall,
  type RequirementCall,
  type ResolvedCall,
} from '../../../../surface/calls/resolved-call.ts';
import type { ValueId } from '../../../../surface/flow/flow-ir.ts';
import { membersOf, type Type } from '../../../../types/type/index.ts';
import type { Violated } from '../../findings/finding.ts';
import { type Input, inputKey, sameInput } from '../../input.ts';
import { escapingCycles, typesBreak } from '../../summaries/escaping.ts';
import { emptySummary, type Summary } from '../../summaries/summary.ts';
import { type Conversion, mappedCycle, type Requirement } from '../../summaries/summary-items.ts';
import { type Holder, placeHolds } from '../body.ts';
import { cycleOf } from '../cycles/cycles.ts';
import {
  type At,
  type Bindings,
  type Bound,
  boundIn,
  closureBindings,
  ownedBy,
} from '../state/bindings.ts';
import type { NodeId } from '../state/node-numbering.ts';
import type { Owner } from '../state/places.ts';
import { mayReassign } from '../state/value-change.ts';
import { openedAndWritten } from './call-items.ts';
import { type Instantiation, instantiated } from './composition.ts';
import { giveResult, withWatched } from './given.ts';
import { type Runner, substitutedInvocations } from './substituted-invocations.ts';

/** How a call is made: where, giving what, instantiated by what, and whether it gives its future. */
interface CallMade {
  readonly site: NodeOf<string>;
  readonly into: ValueId;
  readonly instance: Instantiation;
  readonly isAsync: boolean;
}

/** Applies `summary` at a call binding `bindings`. */
export function applySummary(at: At, made: CallMade, summary: Summary, bindings: Bindings): void {
  const { analysis } = at;
  const given = (input: Input) => boundIn(at, bindings, input);
  const invoked = analysis.context.policy.substitutesCallbacks
    ? substitutedInvocations(at, { made, summary, bound: given }, runner)
    : new Map<string, Bound>();
  const bound = (input: Input) => invoked.get(inputKey(input)) ?? given(input);
  if (analysis.context.policy.findsCycles) {
    checkCycles(at, made, summary, bound);
  }
  // Opened and written as bound before the call's effects relate what it was given.
  openedAndWritten(at, summary, { bound, substitute: (type) => substitutedAt(at, made, type) });
  applyEffects(at, summary, bound);
  const places = [...bindings.values()].flatMap(({ owner }) => ownedBy(owner));
  giveResult(at, made, summary, { bound, places });
  const nodesGiven = [...[...bindings.values()].flatMap(({ nodes }) => nodes), made.into];
  const substituted = new Set(
    summary.invocations.flatMap(({ of }) => (of.kind === 'parameter' ? [of.index] : [])),
  );
  const calledBackInputs = summary.calls.filter(
    (input) => !(input.kind === 'parameter' && substituted.has(input.index)),
  );
  for (const node of calledBackInputs.flatMap((input) => bound(input).nodes)) {
    calledBack(at, node, nodesGiven, new Set());
  }
  for (const node of analysis.nodes.callNodesOf(made.into)) {
    analysis.release(at.state, node);
  }
}

/** How a substitution runs what a call passed (invocations.ts). */
const runner: Runner = {
  apply: (at, made, summary, bindings) => applySummary(at, made, summary, bindings),
  unknown: (at, into, given) => unknownCall(at, into, given),
};

/**
 * A function value `node` the callee calls with what it was `given`, or what it made of it: a
 * closure this body made does what its summary says, its parameters any of those; one this
 * function was given is its own caller's to know; any other is code nobody sees.
 */
function calledBack(at: At, node: NodeId, given: readonly NodeId[], seen: Set<NodeId>): void {
  const { analysis, state } = at;
  if (seen.has(node)) {
    return;
  }
  seen.add(node);
  const known = state.callees.get(node);
  if (known?.kind === 'closure') {
    const bindings = closureBindings(at, known, node);
    const parameters = known.flow.parameters.map(
      (_, index) => ({ kind: 'parameter', index }) as const,
    );
    const bound = (input: Input): Bound =>
      input.kind === 'parameter' && parameters.some(({ index }) => index === input.index)
        ? { nodes: given.filter((each) => state.reach.isLive(each)), owner: undefined }
        : boundIn(at, bindings, input);
    applyEffects(at, known.summary, bound);
    for (const inner of known.summary.calls.flatMap((input) => bound(input).nodes)) {
      calledBack(at, inner, given, seen);
    }
    return;
  }
  if (known?.kind === 'items') {
    return;
  }
  const own = analysis.calledInput(state, node);
  for (const each of given) {
    analysis.leak(state, each);
  }
  analysis.runUnseen(state, { given: [node, ...given], unseen: own === undefined });
}

/** What `summary` does to what its inputs are bound to: its effects, leaks and unseen code. */
function applyEffects(at: At, summary: Summary, bound: (input: Input) => Bound): void {
  for (const input of summary.reassigns) {
    mayReassign(at, bound(input));
  }
  for (const effect of summary.effects) {
    const from = bound(effect.from);
    if (sameInput(effect.from, effect.to)) {
      reachesItself(at, from);
    } else {
      for (const value of bound(effect.to).nodes) {
        withWatched(at, value, (each) => written(at, from, each, effect.inside));
      }
    }
  }
  for (const node of summary.leaks.flatMap((input) => bound(input).nodes)) {
    at.analysis.leak(at.state, node);
  }
  if (summary.unseen) {
    const given = summary.access.flatMap((input) => bound(input).nodes);
    at.analysis.runUnseen(at.state, { given, unseen: true });
  }
}

/** What a call's `summary` requires and always closes, checked or lifted where it is made. */
function checkCycles(
  at: At,
  made: CallMade,
  summary: Summary,
  bound: (input: Input) => Bound,
): void {
  for (const requirement of summary.requirements) {
    checkRequirement(at, made, requirement, bound);
  }
  for (const cycle of summary.always) {
    const substituted = mappedCycle(cycle, (type) => substitutedAt(at, made, type));
    at.analysis.violate({ kind: 'instance' }, made.site, substituted, calleeOf(made));
  }
  if (made.instance.kind === 'call') {
    checkEscapingCalls(at, allWitnessCalls(made.instance.call.witnesses), made.site);
  }
  for (const { to, member } of summary.conversions) {
    const into = substitutedAt(at, made, to);
    if (into.kind === 'any') {
      putIntoAny(at, { to: into, member: substitutedAt(at, made, member) }, made.site);
    }
  }
}

function substitutedAt(at: At, { instance }: CallMade, type: Type): Type {
  return instance.kind === 'call' ? at.analysis.context.substitute(type, instance.call) : type;
}

/** The function a call names, which a finding at it blames. */
function calleeOf({ instance }: CallMade): FunctionDeclaration | undefined {
  return instance.kind === 'call' ? instance.call.function : undefined;
}

/** Checks `requirement` where the call binds its inputs, each holder against each value. */
function checkRequirement(
  at: At,
  made: CallMade,
  requirement: Requirement,
  bound: (input: Input) => Bound,
): void {
  const holderType = substitutedAt(at, made, requirement.holderType);
  const valueType =
    requirement.valueType === undefined
      ? undefined
      : substitutedAt(at, made, requirement.valueType);
  const { facts } = at.analysis.context;
  if (
    at.analysis.relevance(holderType) === 'no' ||
    (valueType !== undefined &&
      !typesBreak(facts, { holder: holderType, value: valueType }, requirement.kind))
  ) {
    return;
  }
  const holder = bound(requirement.holder);
  // A place given by `&` is written into itself, or behind a handle the value in it holds.
  const targets: readonly Target[] =
    holder.owner !== undefined && requirement.lands === 'place'
      ? [holder.owner]
      : holder.nodes.map((node) => ({ kind: 'node', node }));
  // What the call gives is written only where its own type, too, may reach the holder.
  const values = bound(requirement.value).nodes.filter((node) => {
    const type = at.analysis.nodes.typeOf(node);
    return (
      type === undefined || typesBreak(facts, { holder: holderType, value: type }, requirement.kind)
    );
  });
  for (const value of values) {
    for (const target of targets) {
      checkAt(at, made, { target, value, holderType, valueType, requirement });
    }
  }
}

/** Where a write through an input lands: a node it was given, or what owns a place. */
type Target = { readonly kind: 'node'; readonly node: NodeId } | Owner;

/**
 * A requirement's pair at a call: `value` may not reach (or share with) what `target` is; a heap
 * target is the object written into, its own type the holder's rather than the callee's.
 */
interface Pair {
  readonly target: Target;
  readonly value: NodeId;
  /** The requirement's types as the call instantiates them. */
  readonly holderType: Type;
  readonly valueType: Type | undefined;
  readonly requirement: Requirement;
}

function checkAt(
  at: At,
  made: CallMade,
  { target, value, holderType, valueType, requirement }: Pair,
): void {
  const { analysis, state } = at;
  const { kind, origin, lands } = requirement;
  if (target.kind === 'value' && kind === 'reach') {
    return;
  }
  if (target.kind === 'reference' || target.kind === 'value') {
    analysis.lift(state, target.variable, value, { holderType, valueType, kind, origin, lands });
    return;
  }
  const holder: Holder =
    target.kind === 'heap' ? target.holder : { node: target.node, exact: true, type: holderType };
  const exact = holder.exact && kind === 'reach';
  const closes = exact
    ? state.reach.closes(holder.node, value)
    : state.reach.shares(holder.node, value);
  if (closes) {
    if (analysis.recording) {
      const cycle = cycleOf(analysis, state, { ...holder, exact }, value);
      const violated: Violated =
        origin === 'separation'
          ? {
              kind: 'separation',
              separated: { reached: requirement.value, apart: requirement.holder },
            }
          : { kind: 'call' };
      analysis.violate(violated, made.site, cycle, calleeOf(made));
    }
  } else {
    analysis.lift(state, holder.node, value, {
      holderType: holder.type,
      valueType,
      kind,
      origin,
      lands: 'behind',
    });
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
    analysis.link(state, { node, exact: true }, node, false);
  }
}

/** `value` comes to be reached from what `holder` is bound to. */
function written(at: At, holder: Bound, value: NodeId, inside: boolean): void {
  const { analysis, state } = at;
  const { owner } = holder;
  if (owner === undefined) {
    for (const node of holder.nodes) {
      analysis.link(state, { node, exact: true }, value, inside);
    }
  } else if (owner.kind === 'heap') {
    analysis.link(state, owner.holder, value, inside);
    for (const place of inside ? [] : holder.nodes) {
      placeHolds(at, owner.holder, place, value);
    }
  } else {
    at.analysis.context.policy.placeWritten(at, owner.variable, { value, inside });
  }
}

/**
 * `witnesses`, run with values the caller doesn't see by code its body can't see: the callee a
 * generic call gives them to, code calling through an `any` they were put into, or a function
 * named as a value (`closure`). Each one's writes are checked for any values of its parameters'
 * types, its summary as it instantiates it (design.md §5.4).
 */
function checkWitnesses(
  { analysis }: At,
  witnesses: readonly FunctionCall[],
  site: NodeOf<string>,
  kind: 'witness' | 'closure' = 'witness',
): void {
  const { context } = analysis;
  for (const witness of witnesses) {
    const summary = context.calleeSummary(witness) ?? emptySummary;
    const substituted = (type: Type) => context.substitute(type, witness);
    const parameters = context.parametersOf(witness.function);
    const typeOf = (input: Input) => {
      const type = input.kind === 'parameter' ? parameters[input.index]?.type : undefined;
      return type === undefined ? undefined : substituted(type);
    };
    const cycles = escapingCycles(context.facts, instantiated(summary, substituted), typeOf);
    for (const cycle of cycles) {
      analysis.violate({ kind }, site, cycle, witness.function);
    }
  }
}

/**
 * A value put into an `any` at `site`, or by a function called there: code nobody sees may call
 * the witnesses it puts in, so each is checked here; where only an instantiation names them,
 * each call instantiating this function checks them (design.md §5.4).
 */
export function putIntoAny(at: At, { to, member }: Conversion, site: NodeOf<string>): void {
  if (!at.analysis.context.policy.findsCycles) {
    return;
  }
  // A union goes in member by member, each with a witness of its own.
  for (const each of membersOf(member)) {
    const conversion = { to, member: each };
    const witnesses = at.analysis.context.witnessesPutIn(conversion);
    if (witnesses === undefined) {
      at.analysis.liftConversion(conversion);
    } else {
      checkWitnesses(at, witnesses, site);
    }
  }
}

/**
 * The calls code this body doesn't see may make, with values it doesn't see (design.md §5.4): each
 * function's writes checked by types, and those of the witnesses it is given; a requirement call's
 * as its values put into its trait's `any` would be (`requiredEscaping`).
 */
export function checkEscapingCalls(
  at: At,
  calls: readonly ResolvedCall[],
  site: NodeOf<string>,
  kind: 'witness' | 'closure' = 'witness',
): void {
  if (!at.analysis.context.policy.findsCycles) {
    return;
  }
  for (const call of calls) {
    if (call.kind === 'function') {
      checkWitnesses(at, [call], site, kind);
      checkEscapingCalls(at, allWitnessCalls(call.witnesses), site);
    } else {
      requiredEscaping(at, call, site);
    }
  }
}

/**
 * A requirement call whose witnesses this body can't name: on a union holding a type not known
 * yet, or on a computed type, each member's witness runs on values nobody here sees, as if put
 * into the trait's `any`. A call through an `any` was checked where its values went in, and a
 * type parameter's by the call instantiating it, which gives its witnesses.
 */
export function requiredEscaping(
  at: At,
  { requirement }: RequirementCall,
  site: NodeOf<string>,
): void {
  if (requirement.kind !== 'traitBound') {
    putIntoAny(at, { to: requirement.through, member: requirement.on }, site);
  }
}

/**
 * A call of code nobody sees: what it is given escapes, and its result is anything that code may
 * reach, which it may keep: the result is handed to unseen code too, so the code relates it to
 * what it reaches. A function value this function was given is code its caller may know
 * (`unseen` false): only code nobody can know makes the summary say it runs unseen code.
 */
export function unknownCall(at: At, into: ValueId, given: readonly NodeId[], unseen = true): void {
  const { analysis, state } = at;
  for (const node of given) {
    analysis.leak(state, node);
  }
  if (analysis.nodes.isTracked(into)) {
    state.reach.fresh(into);
    state.reach.escape(into);
  }
  analysis.runUnseen(state, { given, unseen });
}
