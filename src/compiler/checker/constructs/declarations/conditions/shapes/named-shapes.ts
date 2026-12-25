/**
 * A shape named where a condition stands (`extends Keyed<Int>`, a bare `Keyed`): its declaration's
 * shape, resolved once per declaration (`declaredShapeOf`), with the type arguments the name writes
 * and its `Self` the site's subject, as a trait's is.
 */

import {
  shapeConditionsMapped,
  shapeOnSubject,
  substituteCondition,
} from '../../../../types/conditions/condition/index.ts';
import { substitutionFor } from '../../../../types/parts/substitution-building.ts';
import type { Shape } from '../../../../types/type/conditions/conditions.ts';
import type { NamedShape } from '../../../../types/written/names/operand-kinds.ts';
import { typeArgumentsFor } from '../../../../types/written/type-arguments.ts';
import type { Reading } from '../site-reading.ts';

/**
 * The shape `source` names, its declaration's with the type arguments its name writes and its
 * `Self` the site's; the error type's fields where they don't fit.
 */
export function namedShape(reading: Reading, { declaration, node: named }: NamedShape): Shape {
  const { checker, module } = reading;
  const typeArguments = typeArgumentsFor(
    { checker, module },
    {
      at: named.span,
      declaration,
      types: named.typeArguments.map(reading.resolve),
      nodes: named.typeArguments,
    },
  );
  const declared = checker.declaredShapeOf(declaration);
  const rules = checker.typeRules;
  const applied =
    typeArguments === undefined
      ? declared
      : shapeConditionsMapped(
          declared,
          (condition) =>
            substituteCondition(
              condition,
              substitutionFor(declaration.typeParameters, typeArguments),
              rules,
            ),
          rules,
        );
  return shapeOnSubject(applied, reading.selfOf(declaration), rules);
}
