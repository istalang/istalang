/**
 * A call, as its callee's summary says (design.md §5.3–§5.5): its requirements checked where the
 * caller's state can decide them and lifted where its own inputs would, its effects and leaks
 * applied, and what it gives related to what it was given (given.ts). What it binds is
 * ../state/bindings.ts's.
 *
 * - **Witnesses** a generic callee is given run as its summary's invocations of them say
 *   (callbacks/substituted-invocations.ts). One it runs no invocation of, a getter meeting a
 *   trait's field or one handed to code it can't see, is called with values the caller doesn't see,
 *   and checked by types (witness-checks.ts).
 * - **Code nobody sees** (an unknown function value, a call through `any` or a requirement): what
 *   it is given escapes, it runs as unseen code, and its result may be anything escaped.
 */

import type { FunctionDeclaration } from '../../../../../syntax/declarations/functions.ts';
import type { NodeOf } from '../../../../../syntax/tree/node.ts';
import type { RequirementOrigin } from '../../../../surface/calls/call-requirements.ts';
import { allWitnessCalls, type FunctionCall } from '../../../../surface/calls/resolved-call.ts';
import type { ValueId } from '../../../../surface/flow/flow-ir.ts';
import {
  type ArgumentTaking,
  argumentTaking,
} from '../../../../types/type/functions/argument-taking.ts';
import type { Type } from '../../../../types/type/index.ts';
import type { Violated } from '../../findings/finding.ts';
import { type Input, inputKey, isFunctionValueInput } from '../../input.ts';
import { typesBreak } from '../../summaries/escaping.ts';
import type { Summary } from '../../summaries/summary.ts';
import { mappedCycle, type Requirement } from '../../summaries/summary-items.ts';
import type { Holder } from '../body.ts';
import { cycleOf } from '../cycles/cycles.ts';
import {
  type At,
  type Bindings,
  type Bound,
  boundIn,
  closureBindings,
  namedInputNodes,
  ownedBy,
} from '../state/bindings.ts';
import type { NodeId } from '../state/node-numbering.ts';
import type { Owner } from '../state/places.ts';
import { lendToFuture, openedAndWritten } from './call-items.ts';
import { type Runner, substitutedInvocations } from './callbacks/substituted-invocations.ts';
import type { Instantiation } from './composition.ts';
import { applyEffects, plainParametersOf } from './effects.ts';
import { giveResult, relate, withWatched } from './given.ts';
import { runGiven, type UnseenGiven, unseenGiven } from './unseen-given.ts';
import { checkEscapingCalls, putIntoAny } from './witness-checks.ts';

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
  const invoked = substitutedInvocations(at, { made, summary, bound: given }, runner);
  const bound = (input: Input) => invoked.get(inputKey(input)) ?? given(input);
  if (analysis.context.policy.findsCycles) {
    checkCycles(at, made, summary, bound);
  }
  // Opened and written as bound before the call's effects relate what it was given.
  openedAndWritten(at, summary, { bound, substitute: (type) => substitutedAt(at, made, type) });
  if (made.isAsync) {
    lendToFuture(at, made.into, { summary, bound });
  }
  applyEffects(at, summary, bound, plainParametersOf(at, made.instance));
  if (invoked.size > 0) {
    // Again, past every write the callee made: its callbacks may run after any of them. A summary's
    // effects only add what may hold (value-change.ts), so the state past all of them holds every
    // state a callback may see between two. The results land on the same nodes (`Nodes.callNode`
    // is keyed by the call and the input), which `bound` names already.
    substitutedInvocations(at, { made, summary, bound: given }, runner);
    if (analysis.context.policy.findsCycles) {
      checkCycles(at, made, summary, bound);
    }
  }
  const places = [...bindings.values()].flatMap(({ owner }) => ownedBy(owner));
  giveResult(at, made, summary, { bound, places });
  const handed = [...[...bindings.values()].flatMap(({ nodes }) => nodes), made.into];
  const substituted = new Set(
    summary.invocations.flatMap(({ of }) => (isFunctionValueInput(of) ? [inputKey(of)] : [])),
  );
  const calledBackInputs = summary.calls.filter((input) => !substituted.has(inputKey(input)));
  for (const node of calledBackInputs.flatMap((input) => bound(input).nodes)) {
    calledBack(at, node, handed, new Set());
  }
  for (const node of analysis.nodes.callNodesOf(made.into)) {
    analysis.release(at.state, node);
  }
}

/** How a substitution runs what a call passed (callbacks/invocations.ts). */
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
  // Called with what it was given in no known order: each is read only where every item is.
  const type = analysis.nodes.typeOf(node);
  const taking: ArgumentTaking =
    type?.kind === 'function' &&
    type.pack === undefined &&
    type.parameters.every((parameter) => argumentTaking(parameter.passing) === 'read')
      ? 'read'
      : 'unsaid';
  const args = given.map((each) => ({ nodes: [each], taking }));
  runGiven(at, unseenGiven(at, node, args), analysis.calledInput(state, node) === undefined);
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
    const { call } = made.instance;
    const substituted = substitutedWitnesses(at, call, summary);
    const unseen = allWitnessCalls(call.witnesses).filter(
      (witness) => !substituted.has(witness.function),
    );
    checkEscapingCalls(at, unseen, made.site);
  }
  for (const { to, member } of summary.conversions) {
    const into = substitutedAt(at, made, to);
    if (into.kind === 'any') {
      putIntoAny(at, { to: into, member: substitutedAt(at, made, member) }, made.site);
    }
  }
}

/**
 * The functions of the witnesses `call` gives that `summary`'s invocations run
 * (callbacks/substituted-invocations.ts).
 */
function substitutedWitnesses(
  at: At,
  call: FunctionCall,
  summary: Summary,
): ReadonlySet<FunctionDeclaration> {
  return new Set(
    summary.invocations.flatMap(({ of }) =>
      of.kind === 'witness' ? (at.analysis.context.witnessFor(of, call)?.function ?? []) : [],
    ),
  );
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
  // What a watching handle may give, bound where a callee's input gives it back, is any value it
  // may be, as where a call gives it (given.ts `withWatched`).
  for (const bare of values) {
    withWatched(at, bare, (value) => {
      for (const target of targets) {
        checkAt(at, made, { target, value, holderType, valueType, requirement });
      }
    });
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
 * A call of code nobody sees: what it is given escapes, and its result is anything that code may
 * reach, which it may keep, and, where the grain finds cycles, what it may give back
 * (../unseen/given-back.ts): the copy demands judge the result as the call's own, as no caller's
 * value it shares. The result is handed to unseen code too, so the code relates it to what it
 * reaches. A function value this function was given is code its caller may know (`unseen` false):
 * only code nobody can know makes the summary say it runs unseen code.
 */
export function unknownCall(at: At, into: ValueId, given: UnseenGiven, unseen = true): void {
  const { analysis, state } = at;
  if (analysis.nodes.isTracked(into)) {
    state.reach.fresh(into);
    state.reach.escape(into);
    const givenBack = analysis.context.policy.findsCycles ? given.givenBack : [];
    for (const node of namedInputNodes(at, givenBack)) {
      relate(at, into, { node, relation: 'aliases' });
    }
  }
  runGiven(at, given, unseen);
}

/**
 * A call through a requirement only an instantiation names the witness of: code nobody sees
 * (`unknownCall`), whose result the grain besides judges as that witness's (`witnessResult`).
 */
export function unknownWitnessCall(at: At, into: ValueId, given: UnseenGiven): void {
  unknownCall(at, into, given);
  // Past the code's own run: what it gives is no holder beside state while it runs.
  at.analysis.context.policy.witnessResult(at, into, given.given);
}

/**
 * A call through `requirement`, no witness known for it: one only an instantiation names
 * (`unknownWitnessCall`) where it is on a type computed from types not known yet, or read from a
 * struct by a key not known yet; a trait bound's on an `any` and a union's members' are whatever
 * value is there, which no instantiation names, plain code nobody sees.
 */
export function unknownRequirementCall(
  at: At,
  into: ValueId,
  given: UnseenGiven,
  { kind }: RequirementOrigin,
): void {
  const run = kind === 'computed' || kind === 'keyed' ? unknownWitnessCall : unknownCall;
  run(at, into, given);
}
