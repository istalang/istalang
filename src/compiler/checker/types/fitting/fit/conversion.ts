/**
 * What a fit converts a value by before it goes into a union, and the value a conversion leaves,
 * which a difference known now tests against what it takes out (index.ts `convertedInto`); one over
 * a type not known yet converts nothing. Lowering reads the conversion; checking reads the value it
 * leaves.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type {
  AnonymousStructType,
  AnyType,
  FunctionType,
  Type,
  UnionType,
} from '../../type/index.ts';
import { tupleType } from '../../type/primitives.ts';
import { singleElement } from './one-element-tuples.ts';

/**
 * What converts a value itself, before it goes into a union: nothing, the conversion into an `any`
 * type or of a nominal struct's value into a shape, a plain function made async (`to`), a value made a
 * one-element tuple (`tupled`), a one-element tuple's element taken out (`untupled`), a literal
 * type's value, or a union of literals', taken as their base (`base`), or the value's parts each
 * converted into `to`'s (`parts`). A conversion of parts says only what it converts into, never
 * how: an instantiation may make it nothing, and lowering derives the rest from the two types as
 * the instantiation made them. A value whose layout only an instantiation decides, of a meet or a
 * difference over a type not known yet (`layoutDecided`), converts as each instantiation's two
 * types fit (`undecided`): the body as checked can't tell how, only that it may. A product whose
 * part is a union goes into the union `to` as each of its products does (`split`, ../part-pairs.ts),
 * told apart by the member that part holds.
 */
export type Conversion =
  | { readonly kind: 'none' }
  | { readonly kind: 'any'; readonly to: AnyType }
  | { readonly kind: 'shape'; readonly to: AnonymousStructType }
  | { readonly kind: 'async'; readonly to: FunctionType }
  | { readonly kind: 'tupled' }
  | { readonly kind: 'untupled' }
  | { readonly kind: 'base' }
  | { readonly kind: 'parts'; readonly to: Type }
  | { readonly kind: 'split'; readonly to: UnionType }
  | { readonly kind: 'undecided' };

/**
 * The type of the value `conversion` leaves of a value of `found`: another value where it makes one
 * (§4.5, §5.2, §6.4), else the very value, whose own type says most of it, a `String` converted
 * into `any(Stringable)` holding no `Int`.
 */
export function convertedValueOf(found: Type, conversion: Conversion): Type {
  switch (conversion.kind) {
    case 'tupled':
      return tupleType([found]);
    case 'untupled':
      return singleElement(found) ?? unreachable('only a one-element tuple is untupled');
    case 'shape':
    case 'async':
      return conversion.to;
    default:
      return found;
  }
}
