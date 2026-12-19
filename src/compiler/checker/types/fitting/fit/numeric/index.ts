/** Numeric construction is a property of the producer and destination. A stored Float and
 * a fractional literal have the same algebraic type, but only the literal still has digits. */

import type { DecimalParts } from '../../../../../../foundation/language/values/decimal.ts';
import type { StdLiterals } from '../../../../../program/std-literals.ts';
import {
  decimalDigits,
  type NumericSource,
} from '../../../../../syntax/expressions/literals/numbers.ts';
import type { NominalType, Type } from '../../../type/index.ts';
import { membersOf } from '../../../type/index.ts';
import { isPrimitive } from '../../../type/primitives.ts';
import { unfolded } from '../../../type/recursive-types.ts';
import type { Fit } from '../index.ts';

export type NumericValue =
  | { readonly kind: 'float'; readonly value: number }
  | ({ readonly kind: 'decimal'; readonly type: NominalType } & DecimalParts);

export interface NumericRules {
  readonly isDecimal: (type: NominalType) => boolean;
  readonly decimalConstant: StdLiterals['decimalConstant'];
}

type Destination =
  | { readonly kind: 'float'; readonly type: Type; readonly integer: bigint }
  | { readonly kind: 'decimal'; readonly type: NominalType };

/** The non-default destination when exactly one is offered. A default base always wins. */
export function numericTarget(source: NumericSource, expected: Type, rules: NumericRules) {
  const members = membersOf(unfolded(expected));
  const base = source.kind === 'integer' ? 'Int' : 'Float';
  if (
    members.some(
      (type) =>
        isPrimitive(type, base) ||
        (type.kind === 'literal' && source.kind === 'integer' && type.value === source.value),
    )
  ) {
    return;
  }
  const targets = members.flatMap((type): Destination[] => {
    if (source.kind === 'integer' && isPrimitive(type, 'Float')) {
      return [{ kind: 'float', type, integer: source.value }];
    }
    if (type.kind === 'nominal' && rules.isDecimal(type)) {
      return [{ kind: 'decimal', type }];
    }
    return [];
  });
  return targets.length > 1 ? 'ambiguous' : targets[0];
}

export function numericConstruction(
  source: NumericSource | undefined,
  expected: Type,
  rules: NumericRules,
): Fit | 'outOfRange' | 'ambiguous' | undefined {
  if (source === undefined) {
    return undefined;
  }
  const target = numericTarget(source, expected, rules);
  if (target === undefined || target === 'ambiguous') {
    return target;
  }
  let value: NumericValue;
  if (target.kind === 'decimal') {
    const [coefficient, exponent] =
      source.kind === 'integer' ? [source.value, 0n] : decimalDigits(source.spelling);
    const parts = rules.decimalConstant(coefficient, exponent);
    if (parts.kind === 'outOfRange') {
      return 'outOfRange';
    }
    value = { kind: 'decimal', type: target.type, units: parts.units, scale: parts.scale };
  } else {
    const nearest = Number(target.integer);
    if (!Number.isFinite(nearest) || BigInt(nearest) !== target.integer) {
      return 'outOfRange';
    }
    value = { kind: 'float', value: nearest };
  }
  const conversion = { kind: 'numeric', value } as const;
  const place = unfolded(expected);
  return place.kind === 'union'
    ? { conversion, into: { union: place, member: target.type } }
    : { conversion };
}

export function numericFit(source: NumericSource | undefined, expected: Type, rules: NumericRules) {
  const result = numericConstruction(source, expected, rules);
  return typeof result === 'object' ? result : undefined;
}
