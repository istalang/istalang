/**
 * Patterns' shapes over the checker's types (§11.3): the constructors each type is made of, the
 * shape a literal gives, and how a shape no case matches is written back as a pattern.
 *
 * - What a type is made of is the algebra's
 *   (constructs/patterns/exhaustiveness/constructors-of.ts), an array's lengths aside
 *   (exhaustiveness.ts): a union's members, each holding its value, and a literal member or `None`
 *   nothing beside its tag, keyed by its value, as a literal pattern is, so `Bool`'s `true` and a
 *   `Bool | Int`'s are one constructor; an enum's variants holding a value (Rule 8); the one
 *   constructor of a tuple, a struct and `Unit`. An open type (`Int`, `String`, a handle, a type
 *   parameter) has no finite set, so only a pattern taking anything covers it.
 * - `==` against a literal counts as a pattern, but only a literal of `Bool`, `Int`, `Float` or
 *   `String` has a shape of its own; any other literal acts as a guard.
 * - A witness is written as a pattern would be, with `_` for anything; a struct in braces, `{…}`
 *   for fields no case looked into, and a variant as its call pattern, as it is built, `(…)` for
 *   fields no case looked into and `...` for the others beside those one did.
 */

import { decimalKey } from '../../../../../foundation/language/values/decimal.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { defaultFloat, signedNumberOf } from '../../../../syntax/expressions/literals/numbers.ts';
import type { Checker } from '../../../check.ts';
import type { AlgebraRules } from '../../../types/algebra/algebra-rules.ts';
import { differenceOf, sampleOf, unionOf } from '../../../types/algebra/index.ts';
import type { NumericValue } from '../../../types/fitting/fit/numeric/index.ts';
import { typeKeys } from '../../../types/identity/type-keys.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { outerLayoutOf } from '../../../types/type/computed-types.ts';
import type { FieldMember, LiteralValue, Type } from '../../../types/type/index.ts';
import { isLiteralOrNone, literalType } from '../../../types/type/literals.ts';
import type { TypeRules } from '../../../types/type/type-rules.ts';
import { arrayElement } from '../../../types/type/well-known.ts';
import { type Constructors, constructorsOf, constructorsTaken } from './constructors-of.ts';
import {
  anyShape,
  type ConstructorKey,
  type ConstructorOf,
  eitherOf,
  guardShape,
  type LiteralKey,
  type NamedKey,
  type Shape,
  type Signature,
  sameConstructorKey,
  type WitnessShape,
} from './shape-forms.ts';

/** What shapes read of the checker: a type's fields and variants, and whether it is an `Array`. */
export type ShapeChecker = Pick<Checker, 'fieldsOf' | 'variantsOf' | 'wellKnownType' | 'typeRules'>;

/** The key of the one constructor of a struct value, and of a tuple. */
export const structKey = 'struct';
export const tupleKey = 'tuple';

/**
 * The constructors of the checker's types: an array's lengths, its layout read through a recursive
 * type's, else what the algebra splits a type into
 * (constructs/patterns/exhaustiveness/constructors-of.ts); undefined for an open type.
 */
export function signatureOf(checker: ShapeChecker): Signature<Type> {
  return (type) => {
    const items = arrayElement(checker, outerLayoutOf(type));
    return items === undefined ? keyedConstructorsOf(checker.typeRules, type) : { items };
  };
}

/** The constructors the algebra splits `type` into, each keyed as a pattern's shape names it. */
export function keyedConstructorsOf(
  rules: TypeRules,
  type: Type,
): readonly ConstructorOf<Type>[] | undefined {
  return keyedConstructors(constructorsOf(type, rules));
}

function keyedConstructors(constructors: Constructors): readonly ConstructorOf<Type>[] | undefined {
  switch (constructors.kind) {
    case 'members':
      return constructors.members.map((member) => ({
        key: memberKey(member),
        arguments: isLiteralOrNone(member) ? [] : [member],
      }));
    case 'variants':
      return constructors.variants.map(({ name, fields }) => ({ key: name, arguments: fields }));
    case 'fields':
      return [{ key: structKey, arguments: constructors.fields }];
    case 'tuple':
      return [{ key: tupleKey, arguments: constructors.items }];
    case 'open':
      return undefined;
    default: {
      const unhandled: never = constructors;
      return unhandled;
    }
  }
}

/**
 * The key of a union's member among its constructors: a literal's is its value's, as a literal
 * pattern's shape is, so `case true` takes the `true` of a `Bool` and of a `Bool | Int` alike.
 */
function memberKey(member: Type): NamedKey {
  return member.kind === 'literal'
    ? literalValueKey(member.value)
    : `member:${typeKeys.typeKey(member)}`;
}

/** The shape of a value of a union's `member`, the member's own value taking `inside`. */
export function memberShape(member: Type, inside: Shape): Shape {
  return {
    kind: 'constructor',
    key: memberKey(member),
    arguments: isLiteralOrNone(member) ? [] : [inside],
  };
}

/**
 * What `shape`, of a value of a union, takes of the value its `member` holds: inverse to
 * `memberShape`; anything where it takes anything, nothing where it takes another member.
 */
export function shapeWithin(shape: Shape, member: Type): Shape {
  switch (shape.kind) {
    case 'any':
    case 'guard':
      return shape;
    case 'constructor':
      return sameConstructorKey(shape.key, memberKey(member))
        ? (shape.arguments[0] ?? anyShape)
        : eitherOf([]);
    case 'or':
      return eitherOf(shape.alternatives.map((alternative) => shapeWithin(alternative, member)));
    case 'array':
      return eitherOf([]);
    default: {
      const unhandled: never = shape;
      return unhandled;
    }
  }
}

/** The row a type selects, or undefined when no constructor can be proved covered. */
export function selectedShape(rules: AlgebraRules, part: Type, taking: Type): Shape | undefined {
  return constructorsTaken<Shape>(part, taking, rules, {
    whole: () => anyShape,
    member: memberShape,
    tuple: (items) => ({ kind: 'constructor', key: tupleKey, arguments: items }),
    alternatives: (_part, choices) => eitherOf(choices),
  });
}

/** A constructor taking no arguments: a variant without fields, or a literal, by its key. */
export function nullaryShape(key: NamedKey): Shape {
  return { kind: 'constructor', key, arguments: [] };
}

/** The shape a literal gives, a guard for one that acts as one; its key is its value. */
export function literalShape(node: Expression, constructed?: NumericValue): Shape {
  if (constructed?.kind === 'decimal') {
    return nullaryShape(decimalKey(constructed));
  }
  const key = constructed?.kind === 'float' ? floatKey(constructed.value) : literalKey(node);
  return key === undefined ? guardShape : nullaryShape(key);
}

function floatKey(value: number): string {
  return `FloatLiteral:${value}`;
}

function literalKey(node: Expression): NamedKey | undefined {
  switch (node.kind) {
    case 'BooleanLiteral':
    case 'StringLiteral':
      return literalValueKey(node.value);
    default: {
      const number = signedNumberOf(node);
      if (number === undefined) {
        return undefined;
      }
      return number.kind === 'integer'
        ? literalValueKey(number.value)
        : floatKey(defaultFloat(number.spelling));
    }
  }
}

/**
 * A value of the open `type` none of the `listed` constructors the cases name is, as the algebra
 * samples it (proposal 21 design 7): `2` for an `Int` the cases take `0` and `1` of; `_` where it
 * names none.
 */
function otherWitness(rules: TypeRules, listed: readonly ConstructorKey[], type: Type): string {
  const taken = listed.flatMap((key) =>
    typeof key !== 'string' && 'literal' in key ? [literalType(key.literal)] : [],
  );
  const sample = sampleOf(differenceOf(type, unionOf(taken, rules), rules), rules);
  return sample === undefined ? '_' : typeText(sample);
}

/** The key of a literal's value, which a literal type's one constructor has too. */
function literalValueKey(value: LiteralValue): LiteralKey {
  return { literal: value };
}

/** A shape of a value of `type` written as the pattern that would match it. */
export function witnessText(checker: ShapeChecker, shape: WitnessShape, type: Type): string {
  if (shape.kind === 'any') {
    return '_';
  }
  if (shape.kind === 'other') {
    return otherWitness(checker.typeRules, shape.listed, type);
  }
  const item = arrayElement(checker, outerLayoutOf(type));
  if (item !== undefined) {
    return arrayWitness(checker, shape, item);
  }
  const split = constructorsOf(type, checker.typeRules);
  if (split.kind === 'members') {
    return memberWitness(checker, shape, { type, members: split.members });
  }
  const { key } = shape;
  if (typeof key !== 'string') {
    unreachable('A length or a literal keys a constructor of no array or type of literals.');
  }
  const made = keyedConstructors(split)?.find((option) => sameConstructorKey(option.key, key));
  const parts = shape.arguments.map((argument, index) =>
    witnessText(checker, argument, made?.arguments[index] ?? type),
  );
  if (key === tupleKey) {
    return `(${parts.join(', ')})`;
  }
  const fields = fieldsOfConstructor(checker, type, key);
  if (fields.length === 0) {
    return key === structKey ? typeText(type) : key;
  }
  return key === structKey
    ? structWitness(typeText(type), fields, parts)
    : variantWitness(key, fields, parts);
}

/** A struct's shape as its pattern: `Point{…}`, or the fields a case looked into, by name. */
function structWitness(
  name: string,
  fields: readonly FieldMember[],
  parts: readonly string[],
): string {
  const looked = fields.flatMap((field, index) =>
    parts[index] === '_' ? [] : [`${field.name} is ${parts[index]}`],
  );
  return looked.length === 0 ? `${name}{…}` : `${name}{${looked.join(', ')}}`;
}

/**
 * A variant's shape as its call pattern, as it is built (§11.3): `Rejected(…)`, or the fields a
 * case looked into, by name, and `...` for the others.
 */
function variantWitness(
  name: string,
  fields: readonly FieldMember[],
  parts: readonly string[],
): string {
  const looked = fields.flatMap((field, index) =>
    parts[index] === '_' ? [] : [`${field.name}: ${parts[index]}`],
  );
  if (looked.length === 0) {
    return `${name}(…)`;
  }
  const others = looked.length < fields.length ? ['...'] : [];
  return `${name}(${[...looked, ...others].join(', ')})`;
}

/** An array's shape, of `items`, as its pattern: `[_, _]`, or `[_, ..._]` for that many or more. */
function arrayWitness(
  checker: ShapeChecker,
  shape: Extract<WitnessShape, { kind: 'constructor' }>,
  items: Type,
): string {
  const orMore = typeof shape.key !== 'string' && 'orMore' in shape.key && shape.key.orMore;
  const written = shape.arguments.map((argument) => witnessText(checker, argument, items));
  return `[${[...written, ...(orMore ? ['..._'] : [])].join(', ')}]`;
}

/**
 * A member of `type`, one of its `members`, as a pattern: what it holds, or the member's type when
 * it holds anything.
 */
function memberWitness(
  checker: ShapeChecker,
  shape: Extract<WitnessShape, { kind: 'constructor' }>,
  { type, members }: { readonly type: Type; readonly members: readonly Type[] },
): string {
  const member = members.find((each) => sameConstructorKey(memberKey(each), shape.key)) ?? type;
  const [inside] = shape.arguments;
  const text = inside === undefined ? '_' : witnessText(checker, inside, member);
  return text === '_' ? typeText(member) : text;
}

function fieldsOfConstructor(
  checker: ShapeChecker,
  type: Type,
  key: string,
): readonly FieldMember[] {
  const variants = type.kind === 'nominal' ? checker.variantsOf(type) : undefined;
  return (
    variants?.find((variant) => variant.name === key)?.fields ??
    (key === structKey ? (checker.fieldsOf(type) ?? []) : [])
  );
}
