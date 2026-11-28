/**
 * Values a part is compared with (§11.3): a literal pattern, and a field compared by an operator.
 *
 * - A literal is compared with `==`, so it has the part's own type. On a union's value it first
 *   selects its member (../selecting/members.ts), so `case 1` against an `Int?` compares the `Int`
 *   held, and `case none` selects `None`. One the part's type can't hold is ruled out where it
 *   selects (../selecting/selections.ts), and a field's `==` its type fixes to fail here (§11.3),
 *   each a `never` test (surface/patterns/checked-pattern.ts).
 * - A field compared with `==` or `!=` follows `==`'s rule (constructs/patterns/equality.ts); any
 *   other comparison calls `op_compare`. Compared with `==` with a value fitting the field's type,
 *   it counts as a pattern for exhaustiveness (`opt == none` takes an optional's `None`).
 */

import type { Expression } from '../../../../../syntax/expressions/index.ts';
import { isImplicitOperator } from '../../../../../syntax/expressions/operators/calling.ts';
import { binaryOperators } from '../../../../../syntax/expressions/operators/index.ts';
import type { LiteralPattern } from '../../../../../syntax/patterns/index.ts';
import type { CompareFieldPattern } from '../../../../../syntax/patterns/structs.ts';
import type { AnchoredSpan } from '../../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { implicitOperatorCall } from '../../../../resolution/applying/implicit.ts';
import { equalityFit } from '../../../../surface/body/equality-fit.ts';
import type { PatternTest } from '../../../../surface/patterns/checked-tests.ts';
import { typeMismatchOf } from '../../../../types/fitting/fit/index.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import type { Type } from '../../../../types/type/index.ts';
import { isPrimitive, noneType } from '../../../../types/type/primitives.ts';
import { nameNodeOf } from '../../../../types/written/names/named-types.ts';
import { equalityOf } from '../../equality.ts';
import { anyShape, guardShape, type Shape } from '../../exhaustiveness/shape-forms.ts';
import { literalShape, memberShape, nullaryShape } from '../../exhaustiveness/shapes.ts';
import { type Leaf, ruledOutLeaf } from '../outcomes/pattern-tests.ts';
import type { ValuePart } from '../taking/parts.ts';
import { byHead, shapedTake } from '../taking/takes.ts';
import type { Reporting } from '../taking/taking.ts';

/**
 * A literal compared with its part by `==`, which the part's type may hold: one it can't was ruled
 * out where the pattern selected (../selecting/selections.ts, proposal 21 Rule 9).
 */
export function literal(walk: Reporting, node: LiteralPattern, part: ValuePart): Leaf {
  const { context } = walk;
  const { value } = node;
  if (value.kind === 'NoneLiteral' && isPrimitive(part.type, 'None')) {
    // `none` is the one value of a `None` part, so it matches every value of it.
    context.expect(value, part.type);
    return { tests: [], take: byHead(() => anyShape) };
  }
  const test = matchValue(walk, part, value, node.span);
  return { tests: [test], take: byHead(() => valueShape(context, value, part.type)) };
}

/** A literal or qualified constant pattern compares the checked value at its fitted type (§11.3). */
export function matchValue(
  walk: Reporting,
  part: ValuePart,
  value: Expression,
  span: AnchoredSpan,
): PatternTest {
  const { context } = walk;
  const compared = { type: context.expression(value, part.type), node: value };
  const { taken } = equalityOf(context, { type: part.type, node: undefined }, compared);
  if (!taken) {
    walk.report(
      typeMismatchOf(span, part.type, compared.type, context.checker.fitting.packageLabelOf),
    );
  }
  return equalTest(part, value, false);
}

/**
 * A field compared by an operator: an ordering through `op_compare`, `==` and `!=` built in, ruled
 * out where the part's type fixes it to fail, and testing nothing where it fixes it to pass;
 * refused where its value, or an `op_compare` call, was reported where it was checked.
 */
export function comparison(
  walk: Reporting,
  item: CompareFieldPattern,
  part: ValuePart,
): Leaf | 'refused' {
  const { context } = walk;
  const { operator, value } = item;
  if (isImplicitOperator(operator)) {
    const called = implicitOperatorCall(context, {
      node: item,
      operator,
      arguments: [
        { type: part.type, node: undefined },
        { type: context.expression(value), node: value },
      ],
    });
    if (called === undefined) {
      return 'refused';
    }
    return {
      tests: [
        {
          kind: 'compare',
          path: part.path,
          site: item,
          value: { kind: 'expression', node: value },
          relation: binaryOperators[operator].meaning.relation,
        },
      ],
      take: shapedTake(guardShape),
    };
  }
  const { negated } = binaryOperators[operator].meaning;
  const type = context.expression(value, part.type);
  if (type.kind === 'error') {
    return 'refused';
  }
  const whole = { type: part.type, node: undefined };
  const { taken, decided } = equalityOf(context, whole, { type, node: value });
  if (decided !== undefined) {
    return decided === negated ? ruledOutLeaf : { tests: [], take: shapedTake(guardShape) };
  }
  if (!taken) {
    walk.report(
      checkerDiagnostics.operatorTypes(item.span, operator, [typeText(part.type), typeText(type)]),
    );
  }
  const source = context.checker.producerOf(context.module, value, type).numeric;
  const counts =
    !negated && context.checker.fitValue({ type, numeric: source }, part.type) !== undefined;
  return {
    tests: [equalTest(part, value, negated)],
    take: shapedTake(counts ? valueShape(context, value, part.type) : guardShape),
  };
}

/**
 * The shape of a value a part is compared with, by `==` or as a literal pattern: a variant without
 * fields is that variant, a literal is itself, and `none` the `None` member, as what a type takes
 * of a part keys it (constructs/patterns/exhaustiveness/constructors-of.ts) (§11.3). Any other
 * value acts as a guard.
 */
function valueShape(context: BodyContext, value: Expression, subject: Type): Shape {
  if (value.kind === 'NoneLiteral') {
    return memberShape(noneType, anyShape);
  }
  const named = nameNodeOf(value);
  const entity = named === undefined ? undefined : context.entityOf(named);
  const isVariant = entity?.kind === 'variant' || entity?.kind === 'variants';
  if (named !== undefined && isVariant) {
    return nullaryShape(named.text);
  }
  const producer = context.checker.producerOf(context.module, value, context.typeOf(value));
  const fit = equalityFit(context.checker, { type: subject }, producer);
  const conversion = fit?.side === 'right' ? fit.fit.conversion : undefined;
  return literalShape(value, conversion?.kind === 'numeric' ? conversion.value : undefined);
}

function equalTest(part: ValuePart, value: Expression, negated: boolean): PatternTest {
  return { kind: 'equal', path: part.path, value: { kind: 'expression', node: value }, negated };
}
