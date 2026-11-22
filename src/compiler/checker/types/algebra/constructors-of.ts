/**
 * What exhaustiveness splits a type into (proposal 21 design 7), in place of its patterns' own
 * reading of each kind: an enum's variants that hold no value (Rule 8) are none of them. And what
 * a type takes of a part by those constructors, which a difference's right side and a pattern's
 * type both are, so exhaustiveness reads one rule for either (`constructorsTaken`).
 *
 * - What is taken is decided now (`'fails'`, proposal 21 Rule 2): a question past its budget takes
 *   nothing, so coverage never counts on it, and the diagnostic retry never changes what a match
 *   covers.
 * - It shares `differenceOf`'s split of the taking type's members against the part
 *   (`membersSharing`), so which members a difference leaves out is decided once.
 */

import { mustHold } from '../type/answers.ts';
import { outerLayoutOf } from '../type/computed-types.ts';
import type { Type } from '../type/index.ts';
import { literalType, tupleElements } from '../type/primitives.ts';
import type { NominalVariant } from '../type/type-rules.ts';
import type { AlgebraRules } from './algebra-rules.ts';
import { isTestable, membersSharing } from './index.ts';
import { isBelow, isEmpty } from './questions.ts';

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

/** What a type takes of a part, by the part's constructors (`constructorsTaken`). */
export type Taken =
  | { readonly kind: 'none' }
  | { readonly kind: 'all' }
  /** The part's members, or the values of an open part, each by what the type takes of it. */
  | { readonly kind: 'members'; readonly members: readonly TakenMember[] }
  /** The tuples of the part's size the type holds, each by what it takes of each item. */
  | { readonly kind: 'rows'; readonly rows: readonly (readonly Taken[])[] };

/** A member of a part, and what a type takes of it. */
interface TakenMember {
  readonly member: Type;
  readonly taken: Taken;
}

const takesNone: Taken = { kind: 'none' };
const takesAll: Taken = { kind: 'all' };

/**
 * What `taking` takes of `part`, by the constructors `part` splits into: all of it; of each member,
 * what it takes of that member; the values a test tells apart it names of an open part (a literal,
 * `None`, a type by its name, an `any` type); or the tuples of the part's size it holds, by what
 * each takes of each item. None where it takes nothing so (the banner).
 */
export function constructorsTaken(part: Type, taking: Type, rules: AlgebraRules): Taken {
  if (mustHold(isBelow(part, taking, rules), 'fails')) {
    return takesAll;
  }
  const split = constructorsOf(part, rules);
  switch (split.kind) {
    case 'members':
      // A part that is its one member, a literal, is taken all or none.
      return takenMembers(
        split.members.map((member) => ({
          member,
          taken: member === part ? takesNone : constructorsTaken(member, taking, rules),
        })),
      );
    case 'open':
      return takenMembers(
        membersSharing(part, taking, rules)
          .filter(namesValuesNow)
          .map((member) => ({ member, taken: takesAll })),
      );
    case 'tuple': {
      const rows = membersSharing(part, taking, rules).flatMap((member) => {
        const items = tupleElements(member);
        const row = (items?.length === split.items.length ? items : []).map((item, at) =>
          constructorsTaken(split.items[at] ?? item, item, rules),
        );
        return row.length > 0 && row.every(takesSome) ? [row] : [];
      });
      return rows.length === 0 ? takesNone : { kind: 'rows', rows };
    }
    default:
      return takesNone;
  }
}

function takenMembers(members: readonly TakenMember[]): Taken {
  const some = members.filter(({ taken }) => takesSome(taken));
  return some.length === 0 ? takesNone : { kind: 'members', members: some };
}

function takesSome(taken: Taken): boolean {
  return taken.kind !== 'none';
}

/**
 * Whether a test for `member` names values of an open part now: a type parameter names the ones
 * each instantiation gives it, so it takes none until then (§11.3).
 */
function namesValuesNow(member: Type): boolean {
  return isTestable(member) && member.kind !== 'parameter';
}
