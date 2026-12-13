/**
 * One substitution rule for function inputs, at the `nodes` grain (proposal 25B, rule 5): a
 * function calling its function parameter names the call's result as an input of its own
 * (`invocation`), and how the arguments it passed relate to its other inputs (`Invocation`); a
 * caller knowing what it passed for that parameter substitutes it there.
 *
 * - **In the function calling its parameter,** the call keeps nothing it is given, as a plain
 *   function parameter's type says (rule 4), and what else it does is the caller's to substitute.
 *   Between this function's own steps it may still change what this function reads afterwards:
 *   handle state reachable from what it was given, whose paths end, and the storage the caller's
 *   code may write (a place given by `&`, a cell, a global), which may now hold anything escaped.
 *   Its result is one input however often it is called, related to what it was given only through
 *   the caller's substitution.
 * - **At a call,** each invocation's arguments are values of the call's own, related to what the
 *   call bound as the invocation says; the function passed runs over them as its summary says, a
 *   closure this body made or a function named as a value; a function this body was given is its
 *   own caller's to substitute, so the call is an invocation of its own; any other is code nobody
 *   sees. The result it gives is the input the callee's summary names.
 */

import type { OperationOf } from '../../../../surface/flow/flow-ir.ts';
import type { Type } from '../../../../types/type/index.ts';
import { type Input, inputKey } from '../../input.ts';
import type { Summary } from '../../summaries/summary.ts';
import type { Invocation } from '../../summaries/summary-items.ts';
import { resultRelations } from '../callers/summarize.ts';
import { capturedBindings } from '../captures.ts';
import { type At, type Bindings, type Bound, nodesGiven } from '../state/bindings.ts';
import type { NodeId } from '../state/node-numbering.ts';
import { endPathsThrough } from '../state/paths.ts';
import { cellMayChange } from '../state/value-change.ts';
import { relateByTypes } from '../unseen/index.ts';
import { giveValue } from './given.ts';

/** How a call is made, as a summary is applied at it (calls.ts). */
interface Made {
  readonly into: number;
  readonly site: OperationOf<'call'>['site'];
}

/**
 * How calls.ts runs what a call passed: a summary over bindings, giving `into`; or code nobody
 * sees, given `given`. Passed in, as calls.ts applies the substitution this module makes.
 */
export interface Runner {
  readonly apply: (
    at: At,
    made: Made & { readonly isAsync: boolean },
    summary: Summary,
    bindings: Bindings,
  ) => void;
  /** Code nobody sees, given `given`, of which it may only read `readOnly` (calls.ts `unknownCall`). */
  readonly unknown: (
    at: At,
    into: NodeId,
    given: readonly NodeId[],
    readOnly: readonly NodeId[],
  ) => void;
}

/**
 * A call of the function parameter at `index`: noted with how its arguments relate to the
 * function's inputs, the paths it may change ended, and its result the invocation input.
 */
export function invokedParameter(
  at: At,
  { into, callee, arguments: args }: OperationOf<'callValue'>,
  index: number,
): void {
  const given = args.map((argument) => nodesGiven(at, [argument]));
  for (const node of given.flat()) {
    endPathsThrough(at.analysis.nodes, at.state, { node, exact: false });
  }
  storageMayChange(at);
  invokedOwn(at, { into, callee, index, given });
}

/**
 * What a callback may change of the storage this function sees between its own steps: a place it
 * was given by `&`, a captured `let`'s cell or a global may now hold anything escaped, as the
 * caller's code the callback runs may write it; paths read through such a cell end.
 */
function storageMayChange(at: At): void {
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
      relateByTypes(state, [node, nodes.reachOf(node)], [other, nodes.reachOf(other)]);
    }
  }
}

/**
 * `into`, the result of calling `callee`, this function's parameter at `index`, given `given`: the
 * call noted, with how what it was given relates to the inputs, and the result the invocation input.
 */
function invokedOwn(
  at: At,
  {
    into,
    callee,
    index,
    given,
  }: {
    readonly into: NodeId;
    readonly callee: NodeId;
    readonly index: number;
    readonly given: readonly (readonly NodeId[])[];
  },
): void {
  const { analysis, state } = at;
  analysis.calledInput(state, callee);
  noteInvocation(at, index, given);
  const node = invocationNode(at, index, resultOf(analysis.nodes.typeOf(callee)));
  if (analysis.nodes.isTracked(into) && node !== undefined) {
    state.reach.copy(into, node);
  }
}

/** What calling a function value of `type` gives, where its type says. */
function resultOf(type: Type | undefined): Type | undefined {
  return type?.kind === 'function' ? type.result : undefined;
}

/** The node of the invocation input of the parameter at `index`, live as given. */
function invocationNode(at: At, index: number, type: Type | undefined): NodeId | undefined {
  if (type === undefined) {
    return undefined;
  }
  const { node } = at.analysis.nodes.namedInput({ kind: 'invocation', parameter: index, type });
  if (!at.state.reach.isLive(node)) {
    at.state.reach.fresh(node);
    at.state.reach.markEscaped(node);
  }
  return node;
}

/** Notes how each argument `given` of a call of the parameter at `index` relates to the inputs. */
function noteInvocation(at: At, index: number, given: readonly (readonly NodeId[])[]): void {
  const { analysis, state } = at;
  if (!analysis.recording) {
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
  const known = analysis.invocations.get(index);
  const invocation: Invocation = {
    parameter: index,
    arguments: argumentsGiven.map((value, position) => {
      const before = known?.arguments[position];
      return {
        relations: [...(before?.relations ?? []), ...value.relations],
        reachesItself: before?.reachesItself === true || value.reachesItself,
      };
    }),
  };
  analysis.invocations.set(index, invocation);
}

/**
 * What a call substitutes for `summary`'s invocations (the banner): each invocation input bound to
 * the result of running what the call passed for its parameter over arguments of the call's own.
 */
export function substitutedInvocations(
  at: At,
  {
    made,
    summary,
    bound,
  }: { readonly made: Made; readonly summary: Summary; readonly bound: (input: Input) => Bound },
  runner: Runner,
): Bindings {
  const bindings = new Map<string, Bound>();
  for (const invocation of summary.invocations) {
    const result = invokedAt(at, { made, invocation, bound }, runner);
    const input: Input = {
      kind: 'invocation',
      parameter: invocation.parameter,
      type: at.analysis.nodes.typeOf(result) ?? { kind: 'error' },
    };
    bindings.set(inputKey(input), { nodes: [result], owner: undefined });
  }
  return bindings;
}

/** The result of running what `made` passed for `invocation`'s parameter, as the banner says. */
function invokedAt(
  at: At,
  {
    made,
    invocation,
    bound,
  }: {
    readonly made: Made;
    readonly invocation: Invocation;
    readonly bound: (input: Input) => Bound;
  },
  runner: Runner,
): NodeId {
  const { analysis, state } = at;
  const { nodes } = analysis;
  const result = nodes.callNode(made.into, `invocation:${invocation.parameter}`);
  state.reach.fresh(result);
  const argumentsGiven = invocation.arguments.map((value, position) => {
    const node = nodes.callNode(made.into, `argument:${invocation.parameter}:${position}`);
    giveValue(at, node, {
      relations: value.relations.flatMap(({ input, relation }) =>
        bound(input).nodes.map((each) => ({ node: each, relation })),
      ),
      reachesItself: value.reachesItself,
    });
    return node;
  });
  const passed = bound({ kind: 'parameter', index: invocation.parameter }).nodes;
  for (const function_ of passed) {
    runPassed(at, { made, result, function_, argumentsGiven }, runner);
  }
  return result;
}

/** Runs the function `function_` a call passed over `argumentsGiven`, giving `result`. */
function runPassed(
  at: At,
  {
    made,
    result,
    function_,
    argumentsGiven,
  }: {
    readonly made: Made;
    readonly result: NodeId;
    readonly function_: NodeId;
    readonly argumentsGiven: readonly NodeId[];
  },
  runner: Runner,
): void {
  const { analysis, state } = at;
  const known = state.callees.get(function_);
  const parameters = new Map(
    argumentsGiven.map((node, index) => [
      inputKey({ kind: 'parameter', index }),
      { nodes: [node], owner: undefined },
    ]),
  );
  if (known?.kind === 'closure') {
    const bindings = capturedBindings(at, known, function_);
    for (const [key, value] of parameters) {
      bindings.set(key, value);
    }
    bindings.set(inputKey({ kind: 'self' }), { nodes: [function_], owner: undefined });
    runner.apply(at, { ...made, into: result, isAsync: known.isAsync }, known.summary, bindings);
  } else if (known?.kind === 'function') {
    const summary = analysis.context.calleeSummary(known.call);
    const called = {
      ...made,
      into: result,
      isAsync: known.call.function.qualifiers.async !== undefined,
    };
    if (summary === undefined) {
      runner.unknown(at, result, argumentsGiven, readOnlyOf(at, function_, argumentsGiven));
    } else {
      runner.apply(at, called, summary, parameters);
    }
  } else if (known?.kind === 'parameter') {
    const given = argumentsGiven.map((each) => [each]);
    invokedOwn(at, { into: result, callee: function_, index: known.index, given });
  } else {
    const readOnly = readOnlyOf(at, function_, argumentsGiven);
    const called = at.analysis.context.policy.keepsByWords ? [function_] : [];
    runner.unknown(at, result, [function_, ...argumentsGiven], [...called, ...readOnly]);
  }
}

/**
 * The arguments `argumentsGiven` code nobody sees may only read, at a grain trusting words: those
 * the function value `function_`'s type takes by value with no `esc` (proposal 25B, rule 5).
 */
function readOnlyOf(
  at: At,
  function_: NodeId,
  argumentsGiven: readonly NodeId[],
): readonly NodeId[] {
  const type = at.analysis.nodes.typeOf(function_);
  if (!at.analysis.context.policy.keepsByWords || type?.kind !== 'function') {
    return [];
  }
  return argumentsGiven.filter((_, position) => {
    const passing = type.parameters[position]?.passing;
    return passing?.kind === 'value' && !passing.esc;
  });
}
