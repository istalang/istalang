/**
 * What a fit converts a value by before it goes into a union, and the value a conversion leaves,
 * which a difference known now tests against what it takes out (../index.ts `convertedInto`); one
 * over a type not known yet converts nothing. Lowering reads the conversion; checking reads the
 * value it leaves.
 */

import { unreachable } from '../../../../../../foundation/structures/unreachable.ts';
import { areDisjoint } from '../../../algebra/questions.ts';
import { reducesOnceKnown } from '../../../parts/knowing.ts';
import type {
  AnonymousStructType,
  AnyType,
  FunctionType,
  Type,
  UnionType,
} from '../../../type/index.ts';
import { membersOf } from '../../../type/index.ts';
import { baseOf } from '../../../type/literals.ts';
import { singleElement, tupleType } from '../../../type/tuples.ts';
import type { Matching } from '../index.ts';
import { adviseTupleLiterals } from '../literal-advice.ts';
import type { NumericValue } from '../numeric/index.ts';
import { fitsByParts } from '../parts.ts';
import { asyncFitOf } from './made-async.ts';
import { singleConversion } from './one-element-tuples.ts';

/**
 * What converts a value itself, before it goes into a union: nothing, the conversion into an `any`
 * type or of a nominal struct's value into an anonymous struct, a plain function made async (`to`),
 * a value made a one-element tuple (`tupled`), a one-element tuple's element taken out
 * (`untupled`), a literal type's value, or a union of literals', taken as their base (`base`), or
 * the value's parts each converted into `to`'s (`parts`). A conversion of parts says only what it
 * converts into, never how: an instantiation may make it nothing, and lowering derives the rest
 * from the two types as the instantiation made them. A value whose layout only an instantiation
 * decides, of a meet or a difference over a type not known yet (`layoutDecided`), converts as each
 * instantiation's two types fit (`undecided`): the body as checked can't tell how, only that it
 * may. A product whose part is a union goes into the union `to` as each of its products does
 * (`split`, ../../conversion-parts.ts), told apart by the member that part holds.
 */
export type Conversion =
  | { readonly kind: 'numeric'; readonly value: NumericValue }
  | { readonly kind: 'none' }
  | { readonly kind: 'any'; readonly to: AnyType }
  | { readonly kind: 'anonymousStruct'; readonly to: AnonymousStructType }
  | { readonly kind: 'async'; readonly to: FunctionType }
  | { readonly kind: 'tupled' }
  | { readonly kind: 'untupled' }
  | { readonly kind: 'base' }
  | { readonly kind: 'parts'; readonly to: Type }
  | { readonly kind: 'split'; readonly to: UnionType }
  | { readonly kind: 'undecided' };

/**
 * The type of the other value `conversion` makes of a value of `found` (§4.5, §5.2, §6.4);
 * undefined where it leaves the very value, whose own type says most of it, a `String` converted
 * into `any(Stringable)` holding no `Int`.
 */
export function madeValueOf(found: Type, conversion: Conversion): Type | undefined {
  switch (conversion.kind) {
    case 'tupled':
      return tupleType([found]);
    case 'untupled':
      return singleElement(found) ?? unreachable('only a one-element tuple is untupled');
    case 'anonymousStruct':
    case 'async':
      return conversion.to;
    default:
      return undefined;
  }
}

/**
 * How `found`, no union, converts into `expected`, no union either; undefined when it can't. Into a
 * difference `A - P` known now, laid out as an `A`, the conversion is chosen by `A`, and the value
 * it leaves must then hold none of `P`'s (Rule 6): `(0,)` never goes into `Int - 0`. One over a
 * type not known yet converts nothing until an instantiation decides it (§4.2).
 */
export function convertedInto(
  found: Type,
  expected: Type,
  rules: Matching,
): Conversion | undefined {
  if (expected.kind !== 'difference' || reducesOnceKnown(expected)) {
    return ownConvertedInto(found, expected, rules);
  }
  const { of, minus } = expected;
  let conversion: Conversion | undefined;
  const held = rules.attempt(() => {
    conversion = rules.exact(of, found) ? { kind: 'none' } : convertedInto(found, of, rules);
    if (conversion === undefined) {
      return false;
    }
    // Another value it makes goes in whole (Rule 6), any literal it holds open kept there (§4.3).
    const made = madeValueOf(found, conversion);
    if (made !== undefined) {
      return rules.fits(made, expected);
    }
    adviseTupleLiterals(found, minus, { advise: rules.advise, rules });
    return rules.holds(areDisjoint(found, minus, rules));
  });
  return held ? conversion : undefined;
}

/** `convertedInto`, `expected` no difference known now. */
function ownConvertedInto(found: Type, expected: Type, rules: Matching): Conversion | undefined {
  const made = asyncFitOf(found, expected, rules);
  if (made !== undefined) {
    return { kind: 'async', to: made };
  }
  const single = singleConversion(found, expected, rules.exact);
  if (single !== undefined) {
    return { kind: single };
  }
  if (expected.kind === 'any') {
    return rules.entersAny(found, expected) ? { kind: 'any', to: expected } : undefined;
  }
  if (expected.kind === 'anonymous') {
    const anonymousStruct = found.kind === 'anonymous' ? found : rules.anonymousStructOf(found);
    if (anonymousStruct !== undefined && rules.exact(expected, anonymousStruct)) {
      return { kind: 'anonymousStruct', to: expected };
    }
  }
  if (isLiteralOf(found, expected, rules.exact)) {
    return { kind: 'base' };
  }
  return rules.attempt(() => fitsByParts(found, expected, rules))
    ? { kind: 'parts', to: expected }
    : undefined;
}

/**
 * Whether `found` is a literal type, or a union of literals, all of `base`'s base; the keys of a
 * struct not known yet are String literals too (§5.2).
 */
function isLiteralOf(
  found: Type,
  base: Type,
  exact: (expected: Type, found: Type) => boolean,
): boolean {
  return membersOf(found).every(
    (member) =>
      (member.kind === 'literal' || member.kind === 'keys') && exact(base, baseOf(member)),
  );
}
