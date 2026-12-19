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

import type { AlgebraRules } from '../../../types/algebra/algebra-rules.ts';
import { isTestedNow, membersSharing } from '../../../types/algebra/index.ts';
import { laidOutElementsOf } from '../../../types/algebra/layout.ts';
import { isBelow, isEmpty } from '../../../types/algebra/questions.ts';
import { unionStoodFor } from '../../../types/conditions/reading/open-bounds.ts';
import { mustHold } from '../../../types/type/answers.ts';
import type { Type } from '../../../types/type/index.ts';
import { baseOf, literalType } from '../../../types/type/literals.ts';
import { outerLayoutOf } from '../../../types/type/recursive-types.ts';
import type { NominalVariant } from '../../../types/type/type-rules.ts';

/**
 * What exhaustiveness splits a type into: a union's members, `Bool`'s two literals, a literal's one
 * value, an enum's variants holding a value (Rule 8), a struct's, a shape's or a tuple's one constructor, a
 * meet's laid out as a tuple too, a member parameter's union's (§8.1), each instantiation making
 * its value one member's, a difference's left side's, which its value is laid out as (Rule 6); else
 * it is open (`Int`, `String`, an `any` type, a type parameter, any other meet over one), and only a
 * pattern taking anything covers it.
 */
export function constructorsOf(type: Type, rules: AlgebraRules): Constructors {
  const ranged = unionStoodFor(type, rules);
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
    case 'meet': {
      const items = laidOutElementsOf(type, rules);
      return items === undefined ? { kind: 'open' } : { kind: 'tuple', items };
    }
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

/** How a client represents a covered part, a selected member, a tuple and their alternatives. */
export interface ConstructorProjection<R> {
  readonly whole: (part: Type) => R;
  readonly member: (type: Type, inside: R) => R;
  readonly tuple: (items: readonly R[]) => R;
  readonly alternatives: (part: Type, choices: readonly R[]) => R;
}

/** Projects the constructors of `part` covered by `taking`; undefined when it takes none. */
export function constructorsTaken<R extends object>(
  part: Type,
  taking: Type,
  rules: AlgebraRules,
  project: ConstructorProjection<R>,
): R | undefined {
  if (mustHold(isBelow(part, taking, rules), 'fails')) {
    return project.whole(part);
  }
  const split = constructorsOf(part, rules);
  const alternatives = (choices: readonly R[]) =>
    choices.length === 0 ? undefined : project.alternatives(part, choices);
  switch (split.kind) {
    case 'members':
      return alternatives(
        split.members.flatMap((member) => {
          // A literal is its own member and was already tested whole.
          const inside =
            member === part ? undefined : constructorsTaken(member, taking, rules, project);
          return inside === undefined ? [] : [project.member(member, inside)];
        }),
      );
    case 'open':
      return alternatives(
        membersSharing(part, taking, rules)
          .filter(isTestedNow)
          .map((member) => openMemberTaken(part, member, rules, project)),
      );
    case 'tuple':
      return alternatives(
        membersSharing(part, taking, rules).flatMap((member) => {
          const items = laidOutElementsOf(member, rules);
          if (items === undefined || items.length !== split.items.length || items.length === 0) {
            return [];
          }
          const row = items.map((item, at) =>
            constructorsTaken(split.items[at] ?? item, item, rules, project),
          );
          return row.every((item) => item !== undefined) ? [project.tuple(row)] : [];
        }),
      );
    default:
      return undefined;
  }
}

/**
 * A type a test tells apart taken of an open `part`: a literal its part doesn't keep apart from its
 * base, as an `any` value's or a type parameter's, inside its base, so `case 0` after `case Int`
 * there is a value of `Int` the earlier case covered.
 */
function openMemberTaken<R extends object>(
  part: Type,
  member: Type,
  rules: AlgebraRules,
  project: ConstructorProjection<R>,
): R {
  const base = baseOf(member);
  // A base made of finitely many literals (`Bool`) is taken as them, as a literal is taken inside
  // it, so `case true` and `case false` cover a later `case Bool` as over `Int | Bool`.
  const literals = member === base ? literalsOf(base, rules) : undefined;
  if (literals !== undefined) {
    const each = literals.map((literal) => project.member(literal, project.whole(literal)));
    return project.member(base, project.alternatives(base, each));
  }
  const inside =
    base === member || mustHold(isBelow(part, base, rules), 'fails')
      ? undefined
      : constructorsTaken(base, member, rules, project);
  return inside === undefined
    ? project.member(member, project.whole(member))
    : project.member(base, inside);
}

/** The literals `type` splits into where it is finitely many of them (`Bool`); else undefined. */
function literalsOf(type: Type, rules: AlgebraRules): readonly Type[] | undefined {
  const split = constructorsOf(type, rules);
  return split.kind === 'members' && split.members.every((member) => member.kind === 'literal')
    ? split.members
    : undefined;
}

/**
 * The enum a value of `type` is of: `type` itself where it is one, else its one member that is;
 * undefined for any other type.
 */
export function enumOf(rules: AlgebraRules, type: Type): Type | undefined {
  const constructors = constructorsOf(type, rules);
  if (constructors.kind === 'variants') {
    return type;
  }
  const enums =
    constructors.kind === 'members'
      ? constructors.members.filter((member) => constructorsOf(member, rules).kind === 'variants')
      : [];
  const [only, ...others] = enums;
  return others.length === 0 ? only : undefined;
}
