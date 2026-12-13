/**
 * A call, as its callee's summary says (design.md §5.3–§5.5): its requirements checked where the
 * caller's state can decide them and lifted where its own inputs would, its effects and leaks
 * applied, and what it gives related to what it was given (given.ts). What it binds is
 * ../state/bindings.ts's.
 *
 * - **Witnesses** a generic callee is given are called with what its body passes them, which the
 *   caller doesn't see, so each witness's requirements are checked against the declaration graph
 *   for any values of its parameters' types.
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
import type { Argument, ValueId } from '../../../../surface/flow/flow-ir.ts';
import type { Passing } from '../../../../types/type/functions/passing.ts';
import { membersOf, type Type } from '../../../../types/type/index.ts';
import type { Violated } from '../../findings/finding.ts';
import { type Input, inputKey } from '../../input.ts';
import { escapingCycles, typesBreak } from '../../summaries/escaping.ts';
import { emptySummary, type Summary } from '../../summaries/summary.ts';
import { type Conversion, mappedCycle, type Requirement } from '../../summaries/summary-items.ts';
import type { Holder } from '../body.ts';
import { cycleOf } from '../cycles/cycles.ts';
import {
  type At,
  type Bindings,
  type Bound,
  boundIn,
  closureBindings,
  nodesGiven,
  ownedBy,
} from '../state/bindings.ts';
import type { NodeId } from '../state/node-numbering.ts';
import type { Owner } from '../state/places.ts';
import { openedAndWritten } from './call-items.ts';
import { instantiated } from './composition.ts';
import { applyEffects, plainParametersOf } from './effects.ts';
import { giveResult } from './given.ts';
import { type Runner, substitutedInvocations } from './invocations.ts';

/** How a call is made: where, giving what, of which callee, and whether it gives its future. */
interface CallMade {
  readonly site: NodeOf<string>;
  readonly into: ValueId;
  readonly callee: FunctionDeclaration | undefined;
  readonly call: FunctionCall | undefined;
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
  applyEffects(at, summary, bound, plainParametersOf(at, made.callee));
  const places = [...bindings.values()].flatMap(({ owner }) => ownedBy(owner));
  giveResult(at, made, summary, { bound, places });
  const handed = [...[...bindings.values()].flatMap(({ nodes }) => nodes), made.into];
  const substituted = new Set(summary.invocations.map(({ parameter }) => parameter));
  const calledBackInputs = summary.calls.filter(
    (input) => !(input.kind === 'parameter' && substituted.has(input.index)),
  );
  for (const node of calledBackInputs.flatMap((input) => bound(input).nodes)) {
    calledBack(at, node, handed, new Set());
  }
  for (const node of analysis.nodes.callNodesOf(made.into)) {
    analysis.release(at.state, node);
  }
}

/** How a substitution runs what a call passed (invocations.ts). */
const runner: Runner = {
  apply: (at, made, summary, bindings) =>
    applySummary(at, { ...made, callee: undefined, call: undefined }, summary, bindings),
  unknown: (at, into, given, readOnly) => unknownCall(at, into, { given, readOnly }),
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
  // At a grain trusting words, calling a function value keeps it nowhere, and one whose type keeps
  // no argument (no item written `esc`) keeps none of what it may be given (`givenToUnseen`).
  const readOnly = analysis.context.policy.keepsByWords
    ? [node, ...(keepsNoArgument(analysis.nodes.typeOf(node)) ? given : [])]
    : [];
  for (const each of given.filter((node_) => !readOnly.includes(node_))) {
    analysis.leak(state, each);
  }
  analysis.runUnseen(state, { given: [node, ...given], readOnly, unseen: own === undefined });
}

/** Whether a function value of `type` keeps no argument it is given: no item of it writes `esc`. */
function keepsNoArgument(type: Type | undefined): boolean {
  return (
    type?.kind === 'function' &&
    type.pack === undefined &&
    type.parameters.every(({ passing }) => passing.kind === 'value' && !passing.esc)
  );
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
    at.analysis.violate({ kind: 'instance' }, made.site, substituted, made.callee);
  }
  if (made.call !== undefined) {
    checkEscapingCalls(at, allWitnessCalls(made.call.witnesses), made.site);
  }
  for (const { to, member } of summary.conversions) {
    const into = substitutedAt(at, made, to);
    if (into.kind === 'any') {
      putIntoAny(at, { to: into, member: substitutedAt(at, made, member) }, made.site);
    }
  }
}

function substitutedAt(at: At, made: CallMade, type: Type): Type {
  return made.call === undefined ? type : at.analysis.context.substitute(type, made.call);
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
      analysis.violate(violated, made.site, cycle, made.callee);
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
export function unknownCall(
  at: At,
  into: ValueId,
  {
    given,
    readOnly = [],
  }: { readonly given: readonly NodeId[]; readonly readOnly?: readonly NodeId[] },
  unseen = true,
): void {
  const { analysis, state } = at;
  for (const node of given.filter((each) => !readOnly.includes(each))) {
    analysis.leak(state, node);
  }
  if (analysis.nodes.isTracked(into)) {
    state.reach.fresh(into);
    state.reach.escape(into);
  }
  analysis.runUnseen(state, { given, readOnly, unseen });
}

/**
 * What a call of code nobody sees is given, each argument of `args` filling a parameter its type
 * passes as `passingOf` says: the nodes of those it may keep, and, at a grain trusting words, those
 * filling a by-value parameter that doesn't write `esc`, which it may only read (proposal 25B, rule
 * 5: unseen code is judged by its declared type).
 */
export function givenToUnseen(
  at: At,
  args: readonly Argument[],
  passingOf: (position: number) => Passing | undefined,
): { readonly given: readonly NodeId[]; readonly readOnly: readonly NodeId[] } {
  const { keepsByWords } = at.analysis.context.policy;
  const readOnly = args.flatMap((argument, position) => {
    const passing = passingOf(position);
    const plain = argument.kind === 'value' && passing?.kind === 'value' && !passing.esc;
    return keepsByWords && plain ? nodesGiven(at, [argument]) : [];
  });
  return { given: nodesGiven(at, args), readOnly };
}
