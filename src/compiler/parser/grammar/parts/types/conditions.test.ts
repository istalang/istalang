/**
 * The condition grammar (§8.1; proposal 22, Rule 2) as declarations write it: parts joined by `and`
 * and `or`, a parenthesized condition grouping them, parentheses around a type kept the type's, and
 * a keyword condition where a nested type stands (Rule 3).
 */

import { describe, expect, it } from 'vitest';
import {
  condition,
  dumpOf,
  fieldEntry,
  int,
  moduleOf,
  named,
  parseAs,
  part,
  typeBinder,
} from '../../../parse.test-kit.ts';

describe('conditions in the new spellings (proposal 22)', () => {
  const point = named('Point');

  it.each([
    [
      'shape Priced<T> { price: T, [_]: within Int }',
      `(ShapeDeclaration Priced [${typeBinder('T')}] (Fields [${fieldEntry('price', named('T'))} (FieldEntry (OtherFields) ${condition(part('within', int))})]))`,
    ],
    [
      'fn f<T: Point, U extends Point and Named>(t: T): t',
      `(FunctionDeclaration _ f [${typeBinder('T', condition(part('_', point)))} ${typeBinder('U', condition(part('extends', point), part('_', named('Named'))))}] [(Parameter _ t _ ${named('T')} _)] _ (Block [(ExpressionStatement t)]))`,
    ],
    [
      'fn f<T: None or extends Point>(t: T): t',
      `(FunctionDeclaration _ f [${typeBinder('T', `(Condition [[${part('_', named('None'))}] [${part('extends', point)}]])`)}] [(Parameter _ t _ ${named('T')} _)] _ (Block [(ExpressionStatement t)]))`,
    ],
    [
      'fn f<T: (None or extends Point) and Named>(t: T): t',
      `(FunctionDeclaration _ f [${typeBinder('T', condition(`(ConditionGroup (Condition [[${part('_', named('None'))}] [${part('extends', point)}]]))`, part('_', named('Named'))))}] [(Parameter _ t _ ${named('T')} _)] _ (Block [(ExpressionStatement t)]))`,
    ],
    [
      'fn f<T: (Int | None)?>(t: T): t',
      `(FunctionDeclaration _ f [${typeBinder('T', condition(part('_', `(OptionalType (ParenthesizedType (UnionType [${int} ${named('None')}])))`)))}] [(Parameter _ t _ ${named('T')} _)] _ (Block [(ExpressionStatement t)]))`,
    ],
    [
      'fn f<T: Box<within Int?>>(t: T): t',
      `(FunctionDeclaration _ f [${typeBinder('T', condition(part('_', `(NamedType [Box] [${conditionType(part('within', `(OptionalType ${int})`))}])`)))}] [(Parameter _ t _ ${named('T')} _)] _ (Block [(ExpressionStatement t)]))`,
    ],
    [
      'fn f<T: (exactly Int, in Status)>(t: T): t',
      `(FunctionDeclaration _ f [${typeBinder('T', condition(part('_', `(TupleType [${conditionType(part('exactly', int))} ${conditionType(part('in', named('Status')))}])`)))}] [(Parameter _ t _ ${named('T')} _)] _ (Block [(ExpressionStatement t)]))`,
    ],
  ])('parses %s', (text, tree) => {
    expect(dumpOf(parseAs('module', text))).toBe(moduleOf(tree));
  });
});

/** The dump of a keyword condition standing where a type does, of one part. */
function conditionType(conditionPart: string): string {
  return `(ConditionType ${condition(conditionPart)})`;
}
