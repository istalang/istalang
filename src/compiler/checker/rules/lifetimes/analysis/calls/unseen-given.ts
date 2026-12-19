/**
 * What code nobody sees is given, and what of it that code may only read (proposal 25B, rule 5):
 * the one home of that rule, which every call of unseen code asks, a function value's, a
 * requirement's with no witness, a function's with no summary, and the unseen code a summary says
 * its callee runs.
 *
 * - **Where nodes are values** (`nodesAreValues`, the `nodes` grain) unseen code is judged by the
 *   words of the type it is called through: a function value it calls is only called; what fills a
 *   parameter taken by value with no `esc` it may only read; and what
 *   fills an `esc` one the function value called may come to hold, as what its captures reach.
 * - **Where nodes are handles** (the `handles` grain) it may keep all it is given, which leaks: a
 *   word never stops a value's handles being kept.
 */

import type { OperationOf } from '../../../../surface/flow/flow-ir.ts';
import {
  type ArgumentTaking,
  argumentTaking,
} from '../../../../types/type/functions/argument-taking.ts';
import type { Passing } from '../../../../types/type/functions/passing.ts';
import { argumentPassing } from '../../../flow/passed-places.ts';
import { nodesAreValues } from '../../type-facts/reach.ts';
import { type At, nodesGiven } from '../state/bindings.ts';
import type { NodeId } from '../state/node-numbering.ts';
import type { GivenBackInput } from '../unseen/given-back.ts';

/** One argument unseen code is given: the nodes filling it, and how it takes them. */
export interface GivenArgument {
  readonly nodes: readonly NodeId[];
  readonly taking: ArgumentTaking;
}

/** What unseen code is given (the banner). */
export interface UnseenGiven {
  /** All it is given, the function value it calls first. */
  readonly given: readonly NodeId[];
  /** What it may only read. */
  readonly readOnly: readonly NodeId[];
  /** The function value called, and what it may come to hold. */
  readonly kept?: { readonly by: NodeId; readonly values: readonly NodeId[] };
  /** Whether the code is a `confined` requirement's (unseen/index.ts `UnseenCall`). */
  readonly confined?: boolean;
  /** Whether its caller substitutes it (unseen/index.ts `UnseenCall`). */
  readonly substituted?: boolean;
  /** What it may give back beside what it reaches (../unseen/given-back.ts). */
  readonly givenBack: readonly GivenBackInput[];
}

/**
 * What code nobody sees, through the function value `called` if any, is given of `args`, and what
 * it may give back.
 */
export function unseenGiven(
  at: At,
  called: NodeId | undefined,
  args: readonly GivenArgument[],
  givenBack: readonly GivenBackInput[] = [],
): UnseenGiven {
  const values = args.flatMap(({ nodes }) => nodes);
  const given = called === undefined ? values : [called, ...values];
  if (!nodesAreValues(at.analysis.context.facts.grain)) {
    return { given, readOnly: [], givenBack };
  }
  const readOnly = args.filter(({ taking }) => taking === 'read').flatMap(({ nodes }) => nodes);
  if (called === undefined) {
    return { given, readOnly, givenBack };
  }
  const kept = values.filter((node) => !readOnly.includes(node));
  return { given, readOnly: [called, ...readOnly], kept: { by: called, values: kept }, givenBack };
}

/** What `operation` gives code nobody sees: each argument, as the parameter it fills takes it. */
export function givenArguments(
  at: At,
  operation: OperationOf<'call'> | OperationOf<'callValue'>,
): readonly GivenArgument[] {
  const { flow } = at.analysis.nodes;
  return operation.arguments.map((argument, position) => ({
    nodes: nodesGiven(at, [argument]),
    taking: argumentTaking(
      argumentPassing(flow, operation, position, at.analysis.context.parametersOf),
    ),
  }));
}

/** The positions of `passings` that unseen code may only read what fills (the banner). */
export function readOnlyPositions(
  at: At,
  passings: readonly (Passing | undefined)[],
): ReadonlySet<number> {
  if (!nodesAreValues(at.analysis.context.facts.grain)) {
    return new Set();
  }
  return new Set(
    passings.flatMap((passing, index) => (argumentTaking(passing) === 'read' ? [index] : [])),
  );
}

/**
 * Runs code nobody sees given `unseen`: what it may keep leaks, the function value called comes to
 * hold what it may keep, and the code runs (unseen/index.ts).
 */
export function runGiven(at: At, unseen: UnseenGiven, isUnseen: boolean): void {
  const { analysis, state } = at;
  const { given, readOnly, kept, confined = false, substituted = false } = unseen;
  for (const node of given.filter((each) => !readOnly.includes(each))) {
    analysis.leak(state, node);
  }
  if (kept !== undefined) {
    for (const value of kept.values) {
      analysis.link(state, { node: kept.by, exact: true }, value, { inside: false });
    }
  }
  analysis.runUnseen(state, {
    given,
    readOnly,
    unseen: isUnseen,
    confined,
    substituted,
  });
}
