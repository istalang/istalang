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
import { type AppValue, appValue } from '../picked/app-value.ts';

/** A choice's value in a schema: the type parameter `V` of an option and of its input. */
export const choiceValue = () => appValue('V');

/** A value as text where no option labels it: a string as itself (one typed in), else its JSON. */
export const choiceText = (value: AppValue): string =>
  typeof value === 'string' ? value : encodeJson(value);
