/**
 * A choice's value: the type parameter `V` of an option and of the input binding one, so an app
 * chooses among its own type (an enum's variants, strings) with no key of its own for each. It
 * crosses as its JSON, and the option a person picks goes back to its state as that JSON, which the
 * state decodes. A struct or a component holding one is generic in `V` (kit/codegen/generate.ts), a
 * `String` unless its caller's binds and options say otherwise.
 */

import { z } from 'zod';
import { istaNames } from '../../kit/ista-types.ts';

/** A choice's value as it crosses: the JSON of whatever an option holds. */
export type ChoiceValue = unknown;

/** How the parameter is written in ista: its name, its bound, and its default. */
export const VALUE_PARAM = {
  name: 'V',
  bound: 'V: Inert & Encodable',
  fallback: 'String',
} as const;

/** A choice's value in a schema. */
export const choiceValue = () =>
  z.custom<ChoiceValue>(() => true).register(istaNames, { kind: 'param', name: VALUE_PARAM.name });
