/**
 * What a call substitutes for its callee's invocations of function inputs (invocations.ts,
 * proposal 25B, rule 5): each invocation's arguments are values of the call's own, related to what
 * the call bound as the invocation says, and what stands for the input runs over them.
 *
 * - **A function parameter:** the function passed runs as its summary says, a closure this body
 *   made or a function named as a value; a function this body was given is its own caller's to
 *   substitute, so the call is an invocation of its own; any other is code nobody sees.
 * - **A witness:** the one the call's instantiation gives runs, over the required function's
 *   parameters as its binding takes them; a dispatch's member that declares the requirement's type
 *   parameter gives it, each such member's running where several share one generic function; one
 *   standing for a requirement on this body's own type parameter is this body's invocation in turn;
 *   a closure's witness, applied in the body that made it, is that body's own; any other is code
 *   nobody sees. So a generic call's result, writes and openings are its instantiation's, as
 *   lowering's closing runs it (witness-closing/index.ts).
 */

import type { FunctionCall } from '../../../../../surface/calls/resolved-call.ts';
import type { OperationOf } from '../../../../../surface/flow/flow-ir.ts';
import type { Type } from '../../../../../types/type/index.ts';
import { type Input, inputKey, invokedKey, type WitnessInput } from '../../../input.ts';
import type { Summary } from '../../../summaries/summary.ts';
import type { Invocation } from '../../../summaries/summary-items.ts';
import { capturedBindings } from '../../captures.ts';
import type { At, Bindings, Bound } from '../../state/bindings.ts';
import type { NodeId } from '../../state/node-numbering.ts';
import type { GivenBackInput } from '../../unseen/given-back.ts';
import { boundBy, calledAs, type Instantiation } from '../composition.ts';
import { giveValue } from '../given.ts';
import { type GivenArgument, type UnseenGiven, unseenGiven } from '../unseen-given.ts';
import { invokedOwn, witnessCalled } from './invocations.ts';

/** How a call is made, as a summary is applied at it (../calls.ts). */
interface Made {
  readonly into: number;
  readonly site: OperationOf<'call'>['site'];
  /** What instantiates the summary applied, giving the witnesses it calls. */
  readonly instance: Instantiation;
}

/**
 * How ../calls.ts runs what a call passed: a summary over bindings, giving `into`; or code nobody
 * sees, given `given`. Passed in, as ../calls.ts applies the substitution this module makes.
 */
export interface Runner {
  readonly apply: (
    at: At,
    made: Made & { readonly isAsync: boolean },
    summary: Summary,
    bindings: Bindings,
  ) => void;
  /** Code nobody sees, given `given` (../calls.ts `unknownCall`). */
  readonly unknown: (at: At, into: NodeId, given: UnseenGiven) => void;
}

/**
 * What a call substitutes for `summary`'s invocations (the banner): each invocation input bound to
 * the result of running what stands for its function input over arguments of the call's own.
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
    const input: Input = { kind: 'invocation', of: invocation.of, type: invocation.result };
    bindings.set(inputKey(input), { nodes: [result], owner: undefined });
  }
  return bindings;
}

/** What one substitution runs at: the call, its invocation's result, of its type, and arguments. */
interface Substituted {
  readonly made: Made;
  readonly result: NodeId;
  readonly type: Type;
  /** The arguments, each as the invoked input takes it (`InvokedArgument.taking`). */
  readonly args: readonly GivenArgument[];
}

/** The result of running what stands for `invocation`'s function input, as the banner says. */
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
  const key = invokedKey(invocation.of);
  const resultType =
    made.instance.kind === 'call'
      ? analysis.context.substitute(invocation.result, made.instance.call)
      : invocation.result;
  const result = nodes.callNode(made.into, `invocation:${key}`, resultType);
  state.reach.fresh(result);
  const args = invocation.arguments.map((value, position) => {
    const node = nodes.callNode(made.into, `argument:${key}:${position}`);
    giveValue(at, node, {
      relations: value.relations.flatMap(({ input, relation }) =>
        bound(input).nodes.map((each) => ({ node: each, relation })),
      ),
      reachesItself: value.reachesItself,
    });
    return { nodes: [node], taking: value.taking };
  });
  const substituted = { made, result, type: invocation.result, args };
  const { of } = invocation;
  if (of.kind === 'witness') {
    runWitness(at, substituted, of, runner);
  } else {
    const passed = bound(of);
    const functions = passed.known === undefined ? passed.nodes : [passed.known];
    const givenBack = passed.givenBack?.() ?? [];
    for (const function_ of functions) {
      runPassed(at, substituted, { function_, givenBack }, runner);
    }
    if (functions.length === 0 && givenBack.length > 0) {
      // A function value holding nothing tracked is no node, yet may give back what it reaches.
      runner.unknown(at, result, unseenGiven(at, undefined, args, givenBack));
    }
  }
  return result;
}

/**
 * Runs the function `function_` a call passed over its arguments, giving its result; one this body
 * can't see gives back `givenBack` too (../../unseen/given-back.ts).
 */
function runPassed(
  at: At,
  substituted: Substituted,
  {
    function_,
    givenBack,
  }: { readonly function_: NodeId; readonly givenBack: readonly GivenBackInput[] },
  runner: Runner,
): void {
  const { made, result, args } = substituted;
  const { analysis, state } = at;
  const known = state.callees.get(function_);
  if (known?.kind === 'closure') {
    const bindings = capturedBindings(at, known, function_);
    for (const [key, value] of positionalBindings(args)) {
      bindings.set(key, value);
    }
    bindings.set(inputKey({ kind: 'self' }), { nodes: [function_], owner: undefined });
    const closure = {
      ...made,
      into: result,
      instance: { kind: 'body' },
      isAsync: known.isAsync,
    } as const;
    runner.apply(at, closure, known.summary, bindings);
  } else if (known?.kind === 'function') {
    runDeclared(at, substituted, { call: known.call, bound: (summary) => summary }, runner);
  } else if (known?.kind === 'parameter') {
    analysis.calledInput(state, function_);
    const of = { kind: 'parameter', index: known.index } as const;
    invokedOwn(at, { into: result, of, type: substituted.type, args });
  } else {
    runner.unknown(at, result, unseenGiven(at, function_, args, givenBack));
  }
}

/**
 * Runs the witness that stands for `witness` at `made` over its arguments, giving its result: the
 * one the instantiating call gives, or each member that declares the requirement's parameter,
 * over the required function's parameters as its binding takes them; a closure's, applied in the
 * body that made it, that body's own.
 */
function runWitness(at: At, substituted: Substituted, witness: WitnessInput, runner: Runner): void {
  const { made, result, args } = substituted;
  const { context } = at.analysis;
  const { instance } = made;
  if (instance.kind === 'body') {
    runOwn(at, substituted, witness, runner);
    return;
  }
  const calls = instance.kind === 'call' ? [instance.call] : instance.calls;
  const met = calls.flatMap((call) => context.witnessFor(witness, call) ?? []);
  if (met.length === 0) {
    runner.unknown(at, result, unseenGiven(at, undefined, args));
  }
  for (const each of met) {
    if (each.kind === 'function') {
      const substitute = (input: Type) => context.substitute(input, each);
      const bound = (summary: Summary) => boundBy(summary, each.binding, substitute);
      runDeclared(at, substituted, { call: each, bound }, runner);
    } else {
      runOwn(at, substituted, witnessCalled(each), runner);
    }
  }
}

/** This body's own invocation of `witness`, for its callers to substitute; code nobody sees if none. */
function runOwn(
  at: At,
  { result, type, args }: Substituted,
  witness: WitnessInput | undefined,
  runner: Runner,
): void {
  if (witness === undefined) {
    runner.unknown(at, result, unseenGiven(at, undefined, args));
  } else {
    invokedOwn(at, { into: result, of: witness, type, args });
  }
}

/**
 * Runs `call`'s declared function over the arguments by position, its summary as `bound` takes it
 * onto them (a witness's binding takes the required function's parameters); code nobody sees where
 * it has none.
 */
function runDeclared(
  at: At,
  { made, result, args }: Substituted,
  { call, bound }: { readonly call: FunctionCall; readonly bound: (summary: Summary) => Summary },
  runner: Runner,
): void {
  const summary = at.analysis.context.calleeSummary(call);
  if (summary === undefined) {
    runner.unknown(at, result, unseenGiven(at, undefined, args));
    return;
  }
  const called = { ...made, into: result, ...calledAs(call) };
  runner.apply(at, called, bound(summary), positionalBindings(args));
}

/** Arguments bound to parameters by position. */
function positionalBindings(args: readonly GivenArgument[]): Map<string, Bound> {
  return new Map(
    args.map(({ nodes }, index) => [
      inputKey({ kind: 'parameter', index }),
      { nodes, owner: undefined },
    ]),
  );
}
