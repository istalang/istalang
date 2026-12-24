/**
 * An array literal's items a type parameter's bound refuses (§8.1): `pick(["id", "nme"])`, for
 * `fn pick<K: keyof(User)>(names: Array<K>)`, is wrong at `"nme"`. Without this, the bound is judged of
 * the union the items give `K`, which only the whole call stands for.
 *
 * Only an item written as a literal is judged: its own type is what it gives, whatever the others
 * are, where any other's is known only as the items agree on one.
 */

import { type Expression, unparenthesized } from '../../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { isBelow } from '../../../types/algebra/questions.ts';
import { typeBoundOf } from '../../../types/conditions/reading/guarantees.ts';
import { substitute } from '../../../types/parts/substitution.ts';
import { openKeysIn } from '../../../types/parts/type-parts.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { type Type, typeParameterOf } from '../../../types/type/index.ts';
import { arrayElement } from '../../../types/type/well-known.ts';
import { writtenLiteral } from '../../../types/written/written-literals.ts';
import type { Application } from '../../choosing/choice.ts';

/** Reports each literal item of `node`, given for `declared`, that its bound refuses; whether any. */
export function explainedItems(
  context: BodyContext,
  node: Expression,
  declared: Type,
  { inference }: Pick<Application, 'inference'>,
): boolean {
  const literal = unparenthesized(node);
  const item =
    literal.kind === 'ArrayLiteral' ? arrayElement(context.checker, declared) : undefined;
  const parameter = item && typeParameterOf(item);
  const bound = parameter && typeBoundOf(context.checker.conditionOf(parameter));
  if (literal.kind !== 'ArrayLiteral' || bound === undefined) {
    return false;
  }
  const { typeRules } = context.checker;
  const within = substitute(bound, inference.substitution(), typeRules);
  if (openKeysIn(within).length > 0) {
    return false;
  }
  const refused = literal.elements.flatMap((element) => {
    const type = element.kind === 'Spread' ? undefined : writtenLiteral(unparenthesized(element));
    return type !== undefined && isBelow(type, within, typeRules).kind === 'no'
      ? [{ element, type }]
      : [];
  });
  for (const { element, type } of refused) {
    context.report(checkerDiagnostics.typeMismatch(element.span, typeText(within), typeText(type)));
  }
  return refused.length > 0;
}
