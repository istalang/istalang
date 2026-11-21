/**
 * What exhaustiveness splits a type into (proposal 21 design 7), in place of its patterns' own
 * reading of each kind: an enum's variants that hold no value (Rule 8) are none of them.
 */

import { mustHold } from '../type/answers.ts';
import { outerLayoutOf } from '../type/computed-types.ts';
import type { Type } from '../type/index.ts';
import { literalType } from '../type/primitives.ts';
import type { NominalVariant } from '../type/type-rules.ts';
import type { AlgebraRules } from './algebra-rules.ts';
import { isEmpty } from './questions.ts';

/**
 * What exhaustiveness splits a type into: a union's members, `Bool`'s two literals, a literal's one
 * value, an enum's variants holding a value (Rule 8), a struct's, a shape's or a tuple's one constructor, a
 * member parameter's union's (§8.1), each instantiation making its value one member's, a
 * difference's left side's, which its value is laid out as (Rule 6); else it is open (`Int`,
 * `String`, an `any` type, a type parameter, a meet over one), and only a pattern taking anything
 * covers it.
 */
export function constructorsOf(type: Type, rules: AlgebraRules): Constructors {
  const ranged = rules.memberUnionOf(type);
  if (ranged !== undefined) {
    return constructorsOf(ranged, rules);
  }
  switch (type.kind) {
    case 'union':
      return { kind: 'members', members: type.members };
    case 'recursive':
    case 'difference':
      return constructorsOf(outerLayoutOf(type), rules);
    case 'literal':
      return { kind: 'members', members: [type] };
    case 'tuple':
      return { kind: 'tuple', items: type.elements };
    case 'primitive':
      if (type.name === 'Bool') {
        return { kind: 'members', members: [literalType(true), literalType(false)] };
      }
      return type.name === 'Unit' ? { kind: 'tuple', items: [] } : { kind: 'open' };
    case 'nominal':
      return declaredConstructors(type, rules);
    case 'anonymous':
      return { kind: 'fields', fields: type.fields.map((field) => field.type) };
    default:
      return { kind: 'open' };
  }
}

/** What exhaustiveness splits a type into (`constructorsOf`). */
export type Constructors =
  | { readonly kind: 'members'; readonly members: readonly Type[] }
  | { readonly kind: 'variants'; readonly variants: readonly NominalVariant[] }
  | { readonly kind: 'fields'; readonly fields: readonly Type[] }
  | { readonly kind: 'tuple'; readonly items: readonly Type[] }
  | { readonly kind: 'open' };

/** The constructors a nominal type's declaration makes it of. */
function declaredConstructors(
  type: Type & { readonly kind: 'nominal' },
  rules: AlgebraRules,
): Constructors {
  const parts = rules.partsOf(type);
  switch (parts.kind) {
    case 'variants':
      return {
        kind: 'variants',
        variants: parts.variants.filter(
          ({ fields }) => !fields.some((field) => mustHold(isEmpty(field, rules), 'fails')),
        ),
      };
    case 'fields':
      return { kind: 'fields', fields: parts.fields };
    default:
      return { kind: 'open' };
  }
}
