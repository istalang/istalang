/**
 * What a type `match`'s cases are told of as a whole (proposal 22, Rule 7):
 *
 * - `case exactly U` with `U` a union never matches: a union subject distributes before any case is
 *   tried, so no member is the union. An error, suggesting `match (T,)`, whose `case (exactly U,):`
 *   matches the union whole.
 * - A case every type meeting it meets an earlier case is unreachable, a warning, as §11.4 warns of
 *   a value `match`'s. Only cases naming no type parameter and binding no variable are compared:
 *   one naming a parameter may collapse into an earlier one in one instantiation alone, which
 *   §11.4 doesn't warn of, and what a variable binds, implication doesn't read.
 */

import type { ModuleId } from '../../../../../program/module-ids.ts';
import type { AliasDeclaration } from '../../../../../syntax/declarations/type-declarations.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import {
  eitherOf,
  unconstrained,
  variablesOf,
} from '../../../../types/conditions/condition/index.ts';
import { implies } from '../../../../types/conditions/implication.ts';
import { typesNamedBy } from '../../../../types/conditions/reading/guarantees.ts';
import { mentionsError, openKeysIn } from '../../../../types/parts/type-parts.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import { rootImplying } from '../../../../types/traits/conditions/implying.ts';
import type { Condition } from '../../../../types/type/conditions/conditions.ts';
import { membersOf } from '../../../../types/type/index.ts';
import type { CaseForm } from '../../../../types/written/matches/type-match.ts';

/** Reports what `alias`'s type `match` cases are told of as a whole (the banner). */
export function checkTypeCases(
  checker: CheckerContext,
  module: ModuleId,
  alias: AliasDeclaration,
): void {
  const cases = checker.typeMatches.typeMatchOf(alias)?.cases ?? [];
  for (const form of cases) {
    const union = exactUnionOf(form.pattern);
    if (union !== undefined) {
      const text = typeText(union);
      checker.report(module, checkerDiagnostics.exactlyUnionCase(form.node.pattern.span, text));
    }
  }
  const implying = rootImplying(checker);
  const compared = cases.filter((form) => isComparable(form));
  for (const [index, form] of compared.entries()) {
    const earlier = compared.slice(0, index).map(({ pattern }) => pattern);
    if (
      earlier.length > 0 &&
      implies(form.pattern, eitherOf(earlier, checker.typeRules), implying)
    ) {
      checker.report(module, checkerDiagnostics.unreachableTypeCase(form.node.pattern.span));
    }
  }
}

/** The union some alternative of `pattern` asks its subject to be exactly; undefined for none. */
function exactUnionOf(pattern: Condition) {
  return pattern.alternatives
    .map(({ exactly }) => exactly)
    .find((type) => type !== undefined && membersOf(type).length > 1);
}

/**
 * Whether `form`'s pattern names no type parameter and binds no variable (the banner), and is no
 * mistake: one reported reads as no condition, `_`'s alone, and covers nothing (§11.4).
 */
function isComparable({ node, pattern }: CaseForm): boolean {
  const mistaken = node.pattern.kind !== 'WildcardPattern' && pattern.key === unconstrained.key;
  const types = typesNamedBy(pattern);
  return (
    !mistaken &&
    variablesOf(pattern).length === 0 &&
    types.every((type) => openKeysIn(type).length === 0 && !mentionsError(type))
  );
}
