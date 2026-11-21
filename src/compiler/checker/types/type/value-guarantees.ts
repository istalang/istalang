/**
 * What a value of a type is a value of by the type's form (proposal 21, Rule 6): a value of `A & B`
 * is a value of each part, and one of `A - P` a value of `A`, so each of those types' guarantees
 * holds of it: the constraints and struct constraints it is known by (../traits/known-constraints.ts),
 * disposal (../traits/disposable.ts) and what it holds (../properties/value-walk.ts). The rule's one
 * home, so a question asked of a meet or a difference reads it here rather than taking either apart.
 *
 * Every other form is the default: a value of it is a value of that type alone. A union is not one
 * of these forms, since a value of `A | B` is a value of one member, not of each.
 */

import type { Type } from './index.ts';

/**
 * The types a value of `type` is a value of, one step down: a meet's parts, a difference's left side,
 * any other type itself (the banner).
 */
export function guaranteedTypesOf(type: Type): readonly Type[] {
  switch (type.kind) {
    case 'meet':
      return type.parts;
    case 'difference':
      return [type.of];
    default:
      return [type];
  }
}
