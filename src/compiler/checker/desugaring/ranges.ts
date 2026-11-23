/**
 * A range literal builds the prelude Range in source evaluation order. Its end is an ordinary
 * RangeEnd constructor, so inclusive and exclusive endpoints survive storage, and the constant
 * evaluator reads both through the same core. The field's expected type selects its variant.
 * Written operands must be Int, even where the Range struct also admits an omitted start.
 */

import { wellKnown } from '../../../foundation/language/well-known/index.ts';
import { rangeEndLayout } from '../../../foundation/language/well-known/variants.ts';
import type { Expression, Range } from '../../syntax/expressions/index.ts';
import { endOf, startOf } from '../../syntax/tree/positions.ts';
import { bound, type Origin, synthesized } from '../contexts/synthesized.ts';
import { intType } from '../types/type/primitives.ts';
import { callOf, preludeName } from './core-nodes.ts';
import type { Desugar } from './index.ts';

export const ranges: Desugar<Range> = {
  core: (context, node) => {
    for (const operand of [node.start, node.end, node.step]) {
      if (operand !== undefined) {
        context.sugars.operand(context, operand, intType);
      }
    }
    const origin = { sugar: node, role: 'range' };
    const { span } = node;
    const start = node.start ?? none(origin, startOf(span));
    const one = { kind: 'IntegerLiteral', span: endOf(span), value: 1n } as const;
    const step = node.step ?? synthesized(origin, one);
    const end = endpoint(origin, node);
    const range = [preludeName(context, origin, wellKnown.range.name, span)] as const;
    const type = { kind: 'NamedType', span, path: range, typeArguments: [] } as const;
    const fields = Object.entries({ start, end, step }).map(([name, value]) => {
      const key = synthesized(origin, {
        kind: 'Identifier',
        span: value.span,
        text: name,
      } as const);
      return synthesized(origin, {
        kind: 'FieldInitializer',
        span: value.span,
        name: key,
        value,
      } as const);
    });
    return synthesized(origin, {
      kind: 'StructLiteral',
      span,
      type: synthesized(origin, type),
      items: fields,
    } as const);
  },
  wording: {},
};

/** `none`, an open side of a range, at `span`. */
function none(origin: Origin, span: Range['span']): Expression {
  return synthesized(origin, { kind: 'NoneLiteral', span } as const);
}

/** Open, Exclusive(bound) or Inclusive(bound), as the Range.end field expects. */
function endpoint(origin: Origin, node: Range): Expression {
  const span = node.end?.span ?? endOf(node.span);
  const closed = node.isInclusive ? rangeEndLayout.inclusive : rangeEndLayout.exclusive;
  const name = node.end === undefined ? rangeEndLayout.open : closed;
  const callee = bound(synthesized(origin, { kind: 'Identifier', span, text: name } as const), {
    kind: 'variants',
    name,
  });
  return node.end === undefined ? callee : callOf(origin, span, callee, [node.end]);
}
