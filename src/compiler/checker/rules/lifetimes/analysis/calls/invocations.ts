/**
 * One substitution rule for function inputs, at the `nodes` grain (proposal 25B, rule 5), as the
 * function calling them sees it: a call of one of its function inputs names the call's result as
 * an input of its own (`invocation`), and how the arguments it passed relate to its other inputs
 * (`Invocation`); a caller knowing what stands for that input substitutes it there
 * (substituted-invocations.ts).
 *
 * - **Function inputs** are its function parameters and its witnesses: a requirement called on one
 *   of its own type parameters (`op_compare(a, b)` under `T: Comparable`) runs whatever witness
 *   each instantiation gives, so it is a parameter only the call instantiating it passes. One rule
 *   for both: the witness's result, writes and openings reach the caller as a lambda's do.
 * - **The call keeps nothing it is given,** as a plain function parameter's type and a
 *   requirement's say (rule 4), and what else it does is the caller's to substitute. Between this
 *   function's own steps it may still change what this function reads afterwards: handle state
 *   reachable from what it was given, whose paths end, and the storage the caller's code may write
 *   (a place given by `&`, a cell, a global), which may now hold anything escaped. Its result is
 *   one input however often it is called, related to what it was given only through the caller's
 *   substitution.
 */

import type { RequirementCall } from '../../../../surface/calls/resolved-call.ts';
import type { OperationOf } from '../../../../surface/flow/flow-ir.ts';
import type { Type } from '../../../../types/type/index.ts';
import { type InvokedInput, inputKey, invokedKey, type WitnessInput } from '../../input.ts';
import type { Invocation } from '../../summaries/summary-items.ts';
import { resultRelations } from '../callers/summarize.ts';
import { type At, functionBindings, nodesGiven } from '../state/bindings.ts';
import type { NodeId } from '../state/node-numbering.ts';
import { endPathsThrough } from '../state/paths.ts';
import { cellMayChange } from '../state/value-change.ts';
import { heldByWords, noteUnseenOpenings, relateByTypes } from '../unseen/index.ts';
import { type GivenArgument, unseenGiven } from './unseen-given.ts';

/**
 * A call of the function parameter at `index`: noted with how its arguments relate to the
 * function's inputs, the paths it may change ended, and its result the invocation input.
 */
export function invokedParameter(
  at: At,
  { into, callee, arguments: args }: OperationOf<'callValue'>,
  index: number,
): void {
  at.analysis.calledInput(at.state, callee);
  const calleeType = at.analysis.nodes.typeOf(callee);
  const passings = calleeType?.kind === 'function' ? calleeType.parameters : [];
  invokedHere(
    at,
    { into, of: { kind: 'parameter', index }, type: resultOf(calleeType) },
    args.map((argument, position) => ({
      nodes: nodesGiven(at, [argument]),
      passing: passings[position]?.passing,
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
    passing: parameters[index]?.passing,
  }));
  invokedHere(at, { into, of: witness, type: at.analysis.nodes.typeOf(into) }, given);
}

/**
 * `into`, a call this body makes of its function input `of`, given `given`: the paths it may
 * change ended, the storage it may change changed, and the call noted as the banner says.
 */
function invokedHere(
  at: At,
  {
    into,
    of,
    type,
  }: { readonly into: NodeId; readonly of: InvokedInput; readonly type: Type | undefined },
  args: readonly GivenArgument[],
): void {
  const given = args.map(({ nodes }) => nodes);
  for (const node of given.flat()) {
    endPathsThrough(at.analysis.nodes, at.state, { node, exact: false });
  }
  storageMayChange(
    at,
    heldByWords(at.analysis, at.state, { ...unseenGiven(at, undefined, args), unseen: false }),
  );
  invokedOwn(at, { into, of, type, given });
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
      relateByTypes(state, [node, nodes.reachOf(node)], [other, nodes.reachOf(other)], held);
    }
  }
}

/**
 * `into`, the result of calling this function's input `of`, of type `type`, given `given`: the
 * call noted, with how what it was given relates to the inputs, and the result the invocation input.
 */
export function invokedOwn(
  at: At,
  {
    into,
    of,
    type,
    given,
  }: {
    readonly into: NodeId;
    readonly of: InvokedInput;
    readonly type: Type | undefined;
    readonly given: readonly (readonly NodeId[])[];
  },
): void {
  const { analysis, state } = at;
  // What the function value runs is code nobody sees here, for what it may open of state: what it
  // is given it only reads, or changes as its type's words let it, handed over.
  noteUnseenOpenings(analysis, state, {
    given: given.flat(),
    readOnly: given.flat(),
    unseen: true,
  });
  noteInvocation(at, { of, type }, given);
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

/** Notes how each argument `given` of a call of `of`, giving a `type`, relates to the inputs. */
function noteInvocation(
  at: At,
  { of, type }: { readonly of: InvokedInput; readonly type: Type | undefined },
  given: readonly (readonly NodeId[])[],
): void {
  const { analysis, state } = at;
  if (!analysis.recording || type === undefined) {
    return;
  }
  const slots = analysis.nodes.inputs.filter((slot) => analysis.nodes.isTracked(slot.node));
  const argumentsGiven = given.map((nodes) => ({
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
      return {
        relations: [...(before?.relations ?? []), ...value.relations],
        reachesItself: before?.reachesItself === true || value.reachesItself,
      };
    }),
  };
  analysis.invocations.set(key, invocation);
}
