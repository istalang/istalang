/**
 * An array literal's items a type parameter's bound refuses (§8.1): `pick(["id", "nme"])`, for
 * `fn pick<K: keyof(User)>(names: Array<K>)`, is wrong at `"nme"`. Without this, the bound is judged of
 * the union the items give `K`, which only the whole call stands for. So once a call's bounds have
 * failed, the arrays its arguments write are read again, through branches and arrays of arrays.
 *
 * Only an item written as a literal is judged: its own type is what it gives, whatever the others
 * are, where any other's is known only as the items agree on one.
 */

import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import { type Expression, unparenthesized } from '../../../../syntax/expressions/index.ts';
import { branchTails } from '../../../../syntax/statements/readings.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { isBelow } from '../../../types/algebra/questions.ts';
import { typeBoundOf } from '../../../types/conditions/reading/guarantees.ts';
import { substitute } from '../../../types/parts/substitution.ts';
import { openKeysIn } from '../../../types/parts/type-parts.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { membersOf, type Type, typeParameterOf } from '../../../types/type/index.ts';
import { arrayElement } from '../../../types/type/well-known.ts';
import { writtenLiteral } from '../../../types/written/written-literals.ts';
import type { Application } from '../../choosing/choice.ts';

/**
 * Reports each literal item of the arrays `node`, given for `declared`, writes that its bound
 * refuses; whether any.
 */
export function explainedItems(
  context: BodyContext,
  node: Expression,
  declared: Type,
  { inference }: Pick<Application, 'inference'>,
): boolean {
  const { checker } = context;
  const { typeRules } = checker;
  const refused = itemsIn(checker, node, declared).flatMap(({ item, parameter }) => {
    const type = writtenLiteral(unparenthesized(item));
    const bound = typeBoundOf(checker.conditionOf(parameter));
    const within = bound && substitute(bound, inference.substitution(), typeRules);
    return type !== undefined &&
      within !== undefined &&
      openKeysIn(within).length === 0 &&
      isBelow(type, within, typeRules).kind === 'no'
      ? [checkerDiagnostics.typeMismatch(item.span, typeText(within), typeText(type))]
      : [];
  });
  for (const mistake of refused) {
    context.report(mistake);
  }
  return refused.length > 0;
}

/** An item an array literal writes, and the type parameter it gives an argument for. */
interface WrittenItem {
  readonly item: Expression;
  readonly parameter: TypeBinder;
}

/** The items of the arrays `node`, given for `declared`, writes for a type parameter alone. */
function itemsIn(
  checker: CheckerContext,
  node: Expression,
  declared: Type,
): readonly WrittenItem[] {
  const written = unparenthesized(node);
  if (written.kind !== 'ArrayLiteral') {
    return branchTails(written).flatMap((tail) =>
      tail === undefined ? [] : itemsIn(checker, tail, declared),
    );
  }
  const elements = written.elements.filter((element) => element.kind !== 'Spread');
  return membersOf(declared).flatMap((member) => {
    const element = arrayElement(checker, member);
    const parameter = element && typeParameterOf(element);
    if (element === undefined) {
      return [];
    }
    return elements.flatMap((item) =>
      parameter === undefined ? itemsIn(checker, item, element) : [{ item, parameter }],
    );
  });
}
