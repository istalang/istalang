/**
 * A choice's value: the type parameter `V` of an option and of the input binding one, so an app
 * chooses among its own type (an enum's variants, strings) with no key of its own for each. It
 * crosses as its JSON, and the option a person picks goes back to its state as that JSON, which the
 * state decodes; a struct or a component holding one is generic in `V`, a `String` unless its
 * caller's binds and options say otherwise.
 *
 * - **Its identity is its JSON**, which ista writes canonically, so equal values are one choice
 *   (`sameChoice`) and have one key (`choiceKey`): what a react-aria collection and an input's
 *   `value` take. The key is URI-encoded, since react-aria finds an item by its key in a CSS
 *   selector, where a JSON string's quotes would need escapes every DOM must read alike. A pick goes
 *   back as the option's own value (`valueOfKey`), never the key.
 */

import { encodeJson } from 'istalang/json';
import { z } from 'zod';
import { istaNames, type TypeParam } from '../../kit/ista-types.ts';

/** A choice's value as it crosses: the JSON of whatever an option holds. */
export type ChoiceValue = unknown;

/** The parameter a choice's value is. */
export const VALUE: TypeParam = {
  name: 'V',
  bound: 'Inert & Encodable',
  traits: [['/std/json', 'Encodable']],
  fallback: 'String',
};

/** A choice's value in a schema. */
export const choiceValue = () =>
  z.custom<ChoiceValue>(() => true).register(istaNames, { kind: 'param', ...VALUE });

/** A choice's value as the key a collection or an input takes. */
export const choiceKey = (value: ChoiceValue): string => encodeURIComponent(encodeJson(value));

/** Whether two values are one choice. */
export const sameChoice = (a: ChoiceValue, b: ChoiceValue) => choiceKey(a) === choiceKey(b);

/** The value among `values` whose key is `key`: what a person picked. */
export const valueOfKey = (
  values: readonly ChoiceValue[],
  key: string | number,
): ChoiceValue | undefined => values.find((value) => choiceKey(value) === String(key));

/** A value as text where no option labels it: a string as itself (one typed in), else its JSON. */
export const choiceText = (value: ChoiceValue): string =>
  typeof value === 'string' ? value : encodeJson(value);
