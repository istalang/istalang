/**
 * What code nobody sees is given, and what of it that code may only read (proposal 25B, rule 5):
 * the one home of that rule, which every call of unseen code asks, a function value's, a
 * requirement's with no witness, a function's with no summary, and the unseen code a summary says
 * its callee runs.
 *
 * - **Where nodes are values** (`nodesAreValues`, the `nodes` grain) unseen code is judged by the
 *   words of the type it is called through: a function value it calls is only called; what fills a
 *   parameter taken by value with no `esc`, of a type words apply to, it may only read; and what
 *   fills an `esc` one the function value called may come to hold, as what its captures reach.
 * - **Where nodes are handles** (the `handles` grain) it may keep all it is given, which leaks: a
 *   word never stops a value's handles being kept.
 */

import { wordsTakenBy } from '../../../../types/type/functions/words-taken.ts';
import type { ParameterSlot } from '../../../../types/type/index.ts';
import { nodesAreValues } from '../../type-facts/reach.ts';
import type { At } from '../state/bindings.ts';
import type { NodeId } from '../state/node-numbering.ts';

/** One argument unseen code is given: the nodes filling it, and the parameter taking them, where known. */
export interface GivenArgument {
  readonly nodes: readonly NodeId[];
  readonly parameter: ParameterSlot | undefined;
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
}

/** What code nobody sees, through the function value `called` if any, is given of `args`. */
export function unseenGiven(
  at: At,
  called: NodeId | undefined,
  args: readonly GivenArgument[],
): UnseenGiven {
  const values = args.flatMap(({ nodes }) => nodes);
  const given = called === undefined ? values : [called, ...values];
  if (!nodesAreValues(at.analysis.context.facts.grain)) {
    return { given, readOnly: [] };
  }
  const readOnly = args
    .filter(({ parameter }) => keepsNoArgument(parameter))
    .flatMap(({ nodes }) => nodes);
  if (called === undefined) {
    return { given, readOnly };
  }
  const kept = values.filter((node) => !readOnly.includes(node));
  return { given, readOnly: [called, ...readOnly], kept: { by: called, values: kept } };
}

/** The positions of `parameters` that unseen code may only read what fills (the banner). */
export function readOnlyPositions(
  at: At,
  parameters: readonly ParameterSlot[],
): ReadonlySet<number> {
  if (!nodesAreValues(at.analysis.context.facts.grain)) {
    return new Set();
  }
  return new Set(
    parameters.flatMap((parameter, index) => (keepsNoArgument(parameter) ? [index] : [])),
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

/**
 * Whether a parameter leaves its argument as it was: by value with no `esc` (§6.1), of a type words
 * apply to; one of a type taking none (a handle) may be kept whatever it writes.
 */
export function keepsNoArgument(parameter: ParameterSlot | undefined): boolean {
  return (
    parameter?.passing.kind === 'value' &&
    !parameter.passing.esc &&
    wordsTakenBy(parameter.type) !== 'none'
  );
}
