/**
 * What a pattern's shape says of the variants of an enum's value (proposal 19, Rule 3): those a
 * value it takes may hold, and the shape of a value holding a variant a test ruled out. The value
 * is of the enum its type is or holds (constructs/patterns/exhaustiveness/constructors-of.ts
 * `enumOf`): the subject itself, or its one enum member, whose values a shape on the union takes
 * inside that member's constructor; where a union holds several, what a pattern selected of it says
 * which one it took.
 *
 * - A shape takes a value of a variant where it names its constructor, or takes anything; a guard
 *   may take anything, so it may take any variant.
 * - The values of variants a test ruled out are values of the type's layout the value can't hold,
 *   so they cover first, as a difference's taken-out values do (outside-values.ts).
 */

import type { Variants } from '../../../contexts/narrowing-facts.ts';
import type { Type } from '../../../types/type/index.ts';
import type { TypeRules } from '../../../types/type/type-rules.ts';
import { enumOf } from './constructors-of.ts';
import { anyShape, eitherOf, type Shape } from './shape-forms.ts';
import { keyedConstructorsOf, memberShape, shapeWithin } from './shapes.ts';

/** A variant of the enum a subject is of, and the shape of every value of it, as the subject's. */
export interface VariantProbe {
  readonly name: string;
  readonly whole: Shape;
}

/**
 * The variants of the enum a value of `subject` is of, each with the shape of its values on
 * `subject`; undefined where it is of no enum.
 */
export function variantProbesOf(
  rules: TypeRules,
  subject: Type,
): readonly VariantProbe[] | undefined {
  const enumType = enumOf(rules, subject);
  if (enumType === undefined) {
    return undefined;
  }
  const onSubject = (shape: Shape) => (enumType === subject ? shape : memberShape(enumType, shape));
  return variantNamesOf(rules, enumType).map(({ name, count }) => ({
    name,
    whole: onSubject(variantShape(name, count)),
  }));
}

/**
 * The variants a value of `subject` that `shape` takes, leaving it `matched`, may hold, of the
 * enum the subject is of, or else of the one `matched` is of (an `A | B` a pattern took an `A` of);
 * undefined for no enum, or where it may hold any.
 */
export function variantsMatched(
  rules: TypeRules,
  { subject, matched }: { readonly subject: Type; readonly matched: Type },
  shape: Shape,
): Variants | undefined {
  const enumType = enumOf(rules, subject) ?? enumOf(rules, matched);
  if (enumType === undefined) {
    return undefined;
  }
  const names = variantNamesOf(rules, enumType).map(({ name }) => name);
  const taken = takenOf(enumType === subject ? shape : shapeWithin(shape, enumType), names);
  return taken.length === names.length ? undefined : new Set(taken);
}

/**
 * The shape of the values of `subject` holding a variant of its enum outside `possible`; nothing
 * for a subject of no enum.
 */
export function ruledOutShape(rules: TypeRules, subject: Type, possible: Variants): Shape {
  const probes = variantProbesOf(rules, subject) ?? [];
  return eitherOf(probes.filter(({ name }) => !possible.has(name)).map(({ whole }) => whole));
}

/** The variants of `enumType`, an enum, by name, each with how many fields it has. */
function variantNamesOf(
  rules: TypeRules,
  enumType: Type,
): readonly { readonly name: string; readonly count: number }[] {
  return (keyedConstructorsOf(rules, enumType) ?? []).flatMap(({ key, arguments: fields }) =>
    typeof key === 'string' ? [{ name: key, count: fields.length }] : [],
  );
}

/** The names among `names` of the variants `shape`, on the enum itself, may take. */
function takenOf(shape: Shape, names: readonly string[]): readonly string[] {
  switch (shape.kind) {
    case 'any':
    case 'guard':
      return names;
    case 'constructor':
      return typeof shape.key === 'string' && names.includes(shape.key) ? [shape.key] : [];
    case 'or':
      return shape.alternatives.flatMap((alternative) => takenOf(alternative, names));
    case 'array':
      return [];
    default: {
      const unhandled: never = shape;
      return unhandled;
    }
  }
}

/** The shape of a value of the variant `name`, its `count` fields each taking anything. */
function variantShape(name: string, count: number): Shape {
  return {
    kind: 'constructor',
    key: name,
    arguments: Array.from({ length: count }, () => anyShape),
  };
}
