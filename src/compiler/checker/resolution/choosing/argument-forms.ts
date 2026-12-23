/**
 * The outer form a parameter's arguments must have (`Button`, `Int`, a function), where its type
 * says one: a key overloads are grouped by, since no argument fits parameters of two forms. Told by
 * the type's own head, so it costs a lookup whatever the type holds, and stays as its type
 * parameters are found.
 *
 * None where values of several forms fit: a type parameter, a union, an `any`; and where one form
 * converts into another: a value into and out of a one-element tuple (§4.5), a struct's into an
 * anonymous struct (§5.2), an integer known by its type into another numeric type (§3.4). `Never`,
 * which fits anywhere, has none either.
 */

import { type Component, componentOf } from '../../types/algebra/emptiness/descriptors.ts';
import type { Type } from '../../types/type/index.ts';
import { isPrimitive } from '../../types/type/primitives.ts';

/** The one form of every argument a parameter of `type` takes; undefined where it takes several. */
export function argumentFormOf(type: Type): Component | undefined {
  const converts =
    type.kind === 'tuple' ||
    type.kind === 'anonymous' ||
    (type.kind === 'literal' && typeof type.value === 'bigint');
  return converts || isPrimitive(type, 'Never') ? undefined : componentOf(type);
}
