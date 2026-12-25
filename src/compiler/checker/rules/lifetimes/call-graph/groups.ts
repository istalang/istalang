/**
 * The recursive groups of the call graph (../lifetimes.ts): functions calling each other are summed
 * up together, from analyses that do nothing, until none changes.
 *
 * - **Its nodes are the functions running code of their own,** a body or defaults: a default may
 *   call back into its function, or into the struct whose field it is, so a group counts its calls.
 * - A function's group is its component of the call graph (foundation/structures/graphs/
 *   components.ts), found in the graph it reaches, so a check reads no body its functions don't
 *   reach. Each group is named by its first member in declaration order, module by module, so
 *   every member finds it alike and shares its entry.
 */

import { compareOrdered } from '../../../../../foundation/language/values/order.ts';
import { sameItems } from '../../../../../foundation/structures/equality.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { defaultValuesOf } from '../../../../syntax/expressions/closures/parameters.ts';
import { hasBody } from '../../flow/function-code.ts';
import type { Analysis } from '../analysis/index.ts';
import { type DefaultsFound, noDefaults } from '../declared.ts';
import { emptySummary, sameSummary } from '../summaries/summary.ts';

/**
 * How a group's members are ordered: by where each is declared (`position`), its module then its
 * place there.
 */
export function declaredBefore(
  position: (declaration: FunctionDeclaration) => readonly [string, number],
): (first: FunctionDeclaration, second: FunctionDeclaration) => number {
  return (first, second) => {
    const [firstModule, firstAt] = position(first);
    const [secondModule, secondAt] = position(second);
    return compareOrdered(firstModule, secondModule) || firstAt - secondAt;
  };
}

/** Whether `declaration` runs code of its own when called: a body, or defaults it writes. */
export function hasCode(declaration: FunctionDeclaration): boolean {
  return hasBody(declaration) || defaultValuesOf(declaration.parameters).length > 0;
}

/** A function's analysis: its body's, with what its defaults find. */
export type FunctionAnalysis = Analysis & { readonly defaults: DefaultsFound };

/** What each default's value relates to, by its parameter's position. */
export type DefaultResults = DefaultsFound['results'];

/** The analyses of a recursive group's members. */
export type GroupAnalyses = ReadonlyMap<FunctionDeclaration, FunctionAnalysis>;

/** The analysis of a function doing nothing: a group's first guess for each member. */
export const doesNothing: FunctionAnalysis = {
  summary: emptySummary,
  violations: [],
  inputTypes: new Map(),
  closures: new Map(),
  copyOpenings: new Map(),
  valueCalls: new Map(),
  defaults: noDefaults,
};

/** Whether two rounds of a group's analyses agree: each member's summary and its defaults'. */
export function sameGroupAnalyses(first: GroupAnalyses, second: GroupAnalyses): boolean {
  return [...first].every(([member, analysis]) => {
    const other = second.get(member);
    return (
      other !== undefined &&
      sameSummary(analysis.summary, other.summary) &&
      sameItems(sameSummary)(analysis.defaults.summaries, other.defaults.summaries)
    );
  });
}
