/** A literal in an inferred immutable initializer has its singleton type (§4.3). Its declaration
 * supplies no expected type. Parentheses pass the resulting type through the usual expression path. */
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../../syntax/expressions/readings.ts';
import type { BodyContext } from '../../../contexts/body-context.ts';
import { literalOrBase } from '../../../types/parts/literal-types.ts';
import type { LiteralValue, Type } from '../../../types/type/index.ts';
import { literalType } from '../../../types/type/primitives.ts';

export function literalAt(
  context: BodyContext,
  node: Expression,
  value: LiteralValue,
  expected: Type | undefined,
): Type {
  return expected === undefined && retainedInitializer(context, node)
    ? literalType(value)
    : literalOrBase(value, expected, context.checker.fitting);
}

function retainedInitializer(context: BodyContext, node: Expression): boolean {
  const declaration = context.checker.inputs
    .holdersOf(context.module, node)
    .find((holder) => holder !== node && holder.kind !== 'Parenthesized');
  return (
    declaration?.kind === 'VariableDeclaration' &&
    !declaration.isMutable &&
    declaration.type === undefined &&
    unparenthesized(declaration.initializer) === node
  );
}
