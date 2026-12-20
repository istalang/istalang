/**
 * A choice's value: the type parameter `V` of an option and of the input binding one, so an app
 * chooses among its own type (an enum's variants, strings) with no key of its own for each. It
 * crosses as its JSON, and the option a person picks goes back to its state as that JSON, which the
 * state decodes; a struct or a component holding one is generic in `V`, a `String` unless its
 * caller's binds and options say otherwise.
 *
 * - **Its identity is its JSON**, as every value the kit keys (values/picked/value-key.ts): equal
 *   values are one choice, with one key, what a react-aria collection and an input's `value` take.
 */

import { encodeJson } from 'istalang/json';
import { z } from 'zod';
import { istaNames, type TypeParam } from '../../kit/ista-types.ts';

/** A choice's value as it crosses: the JSON of whatever an option holds. */
export type ChoiceValue = unknown;

/** The parameter a choice's value is. */
const VALUE: TypeParam = {
  name: 'V',
  bound: [{ name: 'Inert' }, { name: 'Encodable', module: '/std/json' }],
  fallback: 'String',
};

/** A choice's value in a schema. */
export const choiceValue = () =>
  z.custom<ChoiceValue>(() => true).register(istaNames, { kind: 'param', ...VALUE });

/** A value as text where no option labels it: a string as itself (one typed in), else its JSON. */
export const choiceText = (value: ChoiceValue): string =>
  typeof value === 'string' ? value : encodeJson(value);
