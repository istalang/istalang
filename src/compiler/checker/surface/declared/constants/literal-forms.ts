/** Literals as compile-time values (§4.2): a literal's form and type, numbers by their type, and the unit value. */

import type { Literal } from '../../../../syntax/expressions/literals/literals.ts';
import { defaultFloat } from '../../../../syntax/expressions/literals/numbers.ts';
import type { NumericValue } from '../../../types/fitting/fit/numeric/index.ts';
import type { NominalType, Type } from '../../../types/type/index.ts';
import { floatType } from '../../../types/type/primitives.ts';
import type { ConstantForm } from './constant-form.ts';

/** What a duration literal is (§3.1): a `time.Duration`, whose one field is its milliseconds. */
function durationForm(type: NominalType, milliseconds: bigint): ConstantForm {
  return { kind: 'struct', type, fields: [{ kind: 'primitive', value: milliseconds }] };
}

/**
 * The value `literal` writes (§3.1), of `type`, the type checking gave it: `none` is the one value of
 * `None`, written as `null`, as `Unit`'s is; a duration is a `time.Duration`, undefined where its
 * type is no such struct.
 */
export function literalForm(literal: Literal, type: Type | undefined): ConstantForm | undefined {
  switch (literal.kind) {
    case 'FloatLiteral':
      return { kind: 'primitive', value: defaultFloat(literal.spelling) };
    case 'NoneLiteral':
      return unitForm;
    case 'DurationLiteral':
      return type?.kind === 'nominal' ? durationForm(type, literal.value) : undefined;
    default:
      return { kind: 'primitive', value: literal.value };
  }
}

/** The one value a literal type holds (§4.3); undefined for any other type. */
export function literalTypeForm(type: Type): ConstantForm | undefined {
  return type.kind === 'literal' ? { kind: 'primitive', value: type.value } : undefined;
}

export function numericType(value: NumericValue): Type {
  return value.kind === 'float' ? floatType : value.type;
}

/** The exact value selected for a numeric producer's destination. */
export function numericForm(value: NumericValue): ConstantForm {
  return value.kind === 'float' ? { kind: 'primitive', value: value.value } : value;
}

/** The one value of `Unit` and of `None`. */
export const unitForm: ConstantForm = { kind: 'primitive', value: null };
