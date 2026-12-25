/**
 * One substitution rule for function inputs, at both grains (proposal 25B, rule 5), as the
 * function calling them sees it: a call of one of its function inputs names the call's result as
 * an input of its own (`invocation`), and how the arguments it passed relate to its other inputs
 * (`Invocation`); a caller knowing what stands for that input substitutes it there
 * (substituted-invocations.ts).
 *
 * - **Function inputs** are its function parameters, the functions a closure captured and its
 *   witnesses: a requirement called on one
 *   of its own type parameters (`op_compare(a, b)` under `T: Comparable`) runs whatever witness
 *   each instantiation gives, so it is a parameter only the call instantiating it passes. One rule
 *   for both: the witness's result, writes and openings reach the caller as a lambda's do.
 * - **What it is given runs as code nobody sees** (../../unseen/index.ts), keeping what the words
 *   of the function's type let it: the caller substitutes what it does to what it captured, so it
 *   reaches only what it is given and relies on no separation. Given a value of this function's
 *   own, relating to none of its inputs, no caller sees what it does to that value: the call runs
 *   as an unknown function value's does, through the function value, relying on separation.
 * - **Between this function's own steps** it may still change the storage the caller's code may
 *   write (a place given by `&`, a cell, a global), which may now hold anything escaped. Its result
 *   is one input however often it is called, related to what it was given only through the caller's
 *   substitution.
 */

import type { RequirementCall } from '../../../../../surface/calls/resolved-call.ts';
import type { OperationOf } from '../../../../../surface/flow/flow-ir.ts';
import { argumentTaking } from '../../../../../types/type/functions/argument-taking.ts';
import type { Type } from '../../../../../types/type/index.ts';
import {
  type FunctionValueInput,
  type InvokedInput,
  inputKey,
  invokedKey,
  type WitnessInput,
} from '../../../input.ts';
import { joinedArgument } from '../../../summaries/given-value.ts';
import type { Invocation } from '../../../summaries/summary-items.ts';
import { nodesAreValues } from '../../../type-facts/reach.ts';
import { resultRelations } from '../../callers/result-relations.ts';
import { type At, functionBindings, nodesGiven } from '../../state/bindings.ts';
import type { NodeId } from '../../state/node-numbering.ts';
import { cellMayChange } from '../../state/value-change.ts';
import { heldByWords, noteUnseenOpenings, relateByTypes } from '../../unseen/index.ts';
import { type GivenArgument, runGiven, type UnseenGiven, unseenGiven } from '../unseen-given.ts';

/**
 * A call of the function value `of` this body was given: noted with how its arguments relate to the
 * function's inputs, the paths it may change ended, and its result the invocation input.
 */
export function invokedValue(
  at: At,
  { into, callee, arguments: args }: OperationOf<'callValue'>,
  of: FunctionValueInput,
): void {
  at.analysis.calledInput(at.state, callee);
  const calleeType = at.analysis.nodes.typeOf(callee);
  const parameters = calleeType?.kind === 'function' ? calleeType.parameters : [];
  invokedHere(
    at,
    {
      into,
      of,
      type: resultOf(calleeType),
      called: callee,
      confined: false,
    },
    args.map((argument, position) => ({
      nodes: nodesGiven(at, [argument]),
      taking: argumentTaking(parameters[position]?.passing),
    })),
  );
}

/**
 * The witness input `call` stands for, where it is one: a requirement on a type parameter, not on
 * an `any`, and not itself generic. A witness input is one per requirement, while each call of a
 * generic member gives it type arguments and witnesses of its own, which that one input can't
 * carry; such a call stays code nobody sees.
 */
export function witnessCalled(call: RequirementCall): WitnessInput | undefined {
  const { requirement } = call;
  if (
    requirement.kind !== 'traitBound' ||
    requirement.on.kind === 'any' ||
    call.typeArguments.length > 0
  ) {
    return undefined;
  }
  return { kind: 'witness', requirement: { ...requirement, on: requirement.on } };
}

/** A call of the witness `witness` stands for, its arguments by the required function's parameters. */
export function invokedWitness(
  at: At,
  { into, arguments: args }: OperationOf<'call'>,
  { call, witness }: { readonly call: RequirementCall; readonly witness: WitnessInput },
): void {
  const bindings = functionBindings(at, call, args);
  const parameters = at.analysis.context.parametersOf(call.function);
  const given = call.binding.map((_, index) => ({
    nodes: bindings.get(inputKey({ kind: 'parameter', index }))?.nodes ?? [],
    taking: argumentTaking(parameters[index]?.passing),
  }));
  const type = at.analysis.nodes.typeOf(into);
  invokedHere(
    at,
    {
      into,
      of: witness,
      type,
      called: undefined,
      confined: call.function.isConfined,
    },
    given,
  );
}

/** A call this body makes of one of its function inputs: through the value `called`, if any. */
interface Invoked {
  readonly into: NodeId;
  readonly of: InvokedInput;
  readonly type: Type | undefined;
  readonly called: NodeId | undefined;
  /** Whether the input is a `confined` requirement's witness (unseen/index.ts `UnseenCall`). */
  readonly confined: boolean;
}

/**
 * `invoked`, given `args`: what it is given run as code nobody sees, the storage it may change
 * changed, and the call noted as the banner says.
 */
function invokedHere(at: At, invoked: Invoked, args: readonly GivenArgument[]): void {
  const { into, of, type, called, confined } = invoked;
  const given = args.map(({ nodes }) => nodes);
  // A value of this body's own no caller sees: what it passed may keep or change it unseen.
  const substituted = !given.flat().some((node) => relatesToNoInput(at, node));
  const unseen = substituted
    ? { ...onlyCalling(unseenGiven(at, undefined, args), called), confined, substituted }
    : { ...unseenGiven(at, called, args), confined };
  storageMayChange(at, heldByWords(at.analysis, at.state, { ...unseen, unseen: false }));
  if (substituted && called !== undefined && !nodesAreValues(at.analysis.context.facts.grain)) {
    // The caller runs what it passed, but code nobody sees may be handed it later, keeping it
    // where no word stops that (`nodesAreValues`).
    at.analysis.leak(at.state, called);
  }
  runGiven(at, unseen, false);
  invokedOwn(at, { into, of, type, args });
}

/**
 * `given`, with the function value `called` only called by the code it runs, as where that code
 * is given it (../unseen-given.ts): substituted, the code reaches only what it is given, yet
 * storage it may change comes to hold no function value for being called. What a closure does to
 * itself is its maker's to substitute.
 */
function onlyCalling(given: UnseenGiven, called: NodeId | undefined): UnseenGiven {
  return called === undefined ? given : { ...given, readOnly: [called, ...given.readOnly] };
}

/** Whether `node` relates to none of the body's inputs: no caller sees it (unseen/index.ts). */
function relatesToNoInput({ analysis, state }: At, node: NodeId): boolean {
  return (
    state.reach.isLive(node) &&
    analysis.nodes.isTracked(node) &&
    analysis.nodes.inputs.every(
      (slot) => resultRelations(state, node, analysis.inputNodeOf(slot)).length === 0,
    )
  );
}

/**
 * What a callback may change of the storage this function sees between its own steps: a place it
 * was given by `&`, a captured `let`'s cell or a global may now hold anything escaped, as the
 * caller's code the callback runs may write it; paths read through such a cell end.
 */
function storageMayChange(at: At, held: ReadonlySet<NodeId>): void {
  const { analysis, state } = at;
  const { nodes } = analysis;
  const storage = nodes.inputs.flatMap((slot) => {
    if (analysis.references.has(slot.value)) {
      return [slot.value];
    }
    return slot.input.kind === 'cell' || slot.input.kind === 'global' ? [slot.node] : [];
  });
  const escaped = state.reach.escaped();
  for (const node of storage.filter((each) => state.reach.isLive(each))) {
    if (nodes.isCellNode(node)) {
      cellMayChange(at, node);
    }
    for (const other of escaped.filter((each) => each !== node && state.reach.isLive(each))) {
      relateByTypes(state, [node, nodes.reachOf(node)], [other, nodes.reachOf(other)], { held });
    }
  }
}

/**
 * `into`, the result of calling this function's input `of`, of type `type`, given `args`: the
 * call noted, with how what it was given relates to the inputs and how the input takes each, and
 * the result the invocation input.
 */
export function invokedOwn(
  at: At,
  {
    into,
    of,
    type,
    args,
  }: {
    readonly into: NodeId;
    readonly of: InvokedInput;
    readonly type: Type | undefined;
    readonly args: readonly GivenArgument[];
  },
): void {
  const { analysis, state } = at;
  const given = args.map(({ nodes }) => nodes);
  // What the function value runs is code nobody sees here, for what it may open of state: what it
  // is given it only reads, or changes as its type's words let it, handed over.
  noteUnseenOpenings(analysis, state, {
    given: given.flat(),
    readOnly: given.flat(),
    unseen: true,
  });
  noteInvocation(at, { of, type }, args);
  const node = invocationNode(at, of, type);
  if (analysis.nodes.isTracked(into) && node !== undefined) {
    state.reach.copy(into, node);
  }
}

/** What calling a function value of `type` gives, where its type says. */
function resultOf(type: Type | undefined): Type | undefined {
  return type?.kind === 'function' ? type.result : undefined;
}

/** The node of the invocation input of `of`, live as given. */
function invocationNode(at: At, of: InvokedInput, type: Type | undefined): NodeId | undefined {
  if (type === undefined) {
    return undefined;
  }
  const { node } = at.analysis.nodes.namedInput({ kind: 'invocation', of, type });
  if (!at.state.reach.isLive(node)) {
    at.state.reach.fresh(node);
    at.state.reach.markEscaped(node);
  }
  return node;
}

/**
 * Notes how each argument of `args` of a call of `of`, giving a `type`, relates to the inputs, and
 * how `of` takes it.
 */
function noteInvocation(
  at: At,
  { of, type }: { readonly of: InvokedInput; readonly type: Type | undefined },
  args: readonly GivenArgument[],
): void {
  const { analysis, state } = at;
  if (!analysis.recording || type === undefined) {
    return;
  }
  const slots = analysis.nodes.inputs.filter((slot) => analysis.nodes.isTracked(slot.node));
  const argumentsGiven = args.map(({ nodes, taking }) => ({
    taking,
    relations: slots.flatMap((slot) =>
      nodes.flatMap((node) =>
        resultRelations(state, node, analysis.inputNodeOf(slot)).map((relation) => ({
          input: slot.input,
          relation,
        })),
      ),
    ),
    reachesItself: nodes.some((node) => state.reach.reaches(node, node)),
  }));
  const key = invokedKey(of);
  const known = analysis.invocations.get(key);
  const invocation: Invocation = {
    of,
    result: type,
    arguments: argumentsGiven.map((value, position) => {
      const before = known?.arguments[position];
      return before === undefined ? value : joinedArgument([before, value]);
    }),
  };
  analysis.invocations.set(key, invocation);
}
