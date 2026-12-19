/**
 * The one structural walk of a type every key is spelled by, and the numbers that spell an
 * identity in a checker's keys (./index.ts).
 *
 * - A nominal type or a type parameter is itself by an object's identity: an entity, or the
 *   parameter's declaration; an `any` type is its traits' with their arguments, sorted, since its
 *   trait bounds are a set. A string can carry that identity only as a number. The numbers are the
 *   module's, so an object keys alike in every checker and in every revision of a program; lowering
 *   keys its function-table entries through the same unit. No number ever reaches lowering's
 *   output: it finds entries by these keys, and persists their table keys, this key with each
 *   identity spelled by a qualified name in place of its number (lowering/tables/keys/names.ts).
 * - Every key, a table key too, is spelled by one structural walk (`structureKeyOf`), how an
 *   identity is spelled passed in (`IdentitySpelling`), so an attribute a type gains is keyed once
 *   for both.
 * - An anonymous struct (§5.2) is its field names and their keys, in name order, as the type keeps
 *   its fields: `{x:Int,y:Int}` however it was written. The key is the canonical text itself, never
 *   a digest, since a collision would make two types one without any error.
 * - A literal type is its value, a string's quoted as JSON, so no text it holds can end it early.
 * - A union is its members' keys, sorted, since its members are a set.
 * - A type computed from types not known yet (`T.Data`, `S["meta"]`, `keyof(S)`) is its parts'
 *   keys: such a type is opaque, equal only to itself (§8.1). A mapped struct type not reduced yet
 *   keys its own parameter by how deep it binds, so its spelling's name for it never makes two
 *   types; it starts with `*`, as no other type's key does, so it never keys alike with an
 *   anonymous struct.
 */

import { type Handlers, handlerOf } from '../../../../../foundation/structures/kind-table.ts';
import { memo } from '../../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { MappedType, MatchType } from '../../type/computed/computed-types.ts';
import type { FieldSource } from '../../type/conditions/conditions.ts';
import type { UnreducedUse } from '../../type/error-type.ts';
import { functionSlots } from '../../type/functions/function-slots.ts';
import { passingText, plainValue } from '../../type/functions/passing.ts';
import type {
  AnonymousStructType,
  FunctionType,
  NominalEntity,
  ParameterKey,
  RecursiveUse,
  TraitBound,
  Type,
  TypeParameterType,
  VariableType,
} from '../../type/index.ts';
import { literalText } from '../../type/literals.ts';
import type { Trait } from '../../type/traits/trait.ts';
import { tuplePassings } from '../../type/tuples.ts';
import { unionKeyOf } from '../recursive-terms.ts';

/** Every identity numbered so far; an object no longer reachable lets its number go. */
const identities = new WeakMap<object, number>();
let numbered = 0;

/** An anonymous struct's key (`TypeKeys.anonymousStructKey`), or a recursive type's. */
export type AnonymousStructKey = `{${string}` | `~[${string}`;

/**
 * How a key spells what a type names by an object's identity rather than by its structure: by
 * the module's numbers in a checker's keys; by qualified names in lowering's table keys, which
 * never meet a type only a checker does.
 */
export interface IdentitySpelling {
  /** A nominal type's entity. */
  readonly entity: (entity: NominalEntity) => string;
  /** The trait an `any` type's trait bound names. */
  readonly trait: (trait: Trait) => string;
  /**
   * A type parameter, its parts keyed by `key`; of an instantiated type, only the `Self` an `any`
   * type's trait bound names.
   */
  readonly parameter: (type: TypeParameterType, key: (part: Type) => string) => string;
  /** A variable of an open system, its parts keyed by `key`. */
  readonly variable: (type: VariableType, key: (part: Type) => string) => string;
  /**
   * A type only a checker meets, which an instantiation reduces: a mapped struct type not reduced
   * yet, or a use of a type `match` alias, its parts keyed by `key`.
   */
  readonly unreduced: (type: MappedType | MatchType, key: (part: Type) => string) => string;
}

export function identityOf(object: object): number {
  return memo(identities, object, () => {
    numbered += 1;
    return numbered;
  });
}

/** How one walk keys a type's parts and spells the identities it names. */
interface KeyWalk {
  readonly spelling: IdentitySpelling;
  readonly key: (each: Type) => string;
}

/** A type of each kind keyed by its parts (`structureKeyOf`). */
const structureKeys: Handlers<KeyWalk, Type, [], string> = {
  primitive: (_, type) => type.name,
  error: () => '?',
  parameter: ({ spelling, key }, type) => spelling.parameter(type, key),
  variable: ({ spelling, key }, type) => spelling.variable(type, key),
  mapped: ({ spelling, key }, type) => spelling.unreduced(type, key),
  match: ({ spelling, key }, type) => spelling.unreduced(type, key),
  nominal: ({ spelling, key }, type) =>
    `#${spelling.entity(type.entity)}<${type.arguments.map(key).join(',')}>`,
  anonymous: ({ key }, type) => anonymousStructKeyOf(type, key),
  recursive: () => unreachable('A recursive type is keyed by its graph.'),
  tuple: ({ key }, type) => {
    const passings = tuplePassings(type);
    return `(${type.elements.map((each, index) => `${passingText(passings[index] ?? plainValue)}${key(each)}`).join(',')})`;
  },
  function: ({ key }, type) => functionKeyOf(type, key),
  any: ({ spelling, key }, type) =>
    `any{${type.traitBounds
      .map((bound) => boundKeyOf(bound, spelling.trait, key))
      .sort()
      .join('&')}}`,
  literal: (_, type) => `=${literalText(type.value)}`,
  union: ({ key }, type) => unionKeyOf(type.members.map(key).sort()),
  meet: ({ key }, type) => `meet{${type.parts.map(key).sort().join('&')}}`,
  difference: ({ key }, type) => `minus{${key(type.of)},${key(type.minus)}}`,
  associated: ({ key }, type) => `${key(type.of)}.${type.name}`,
  field: ({ key }, type) => `${key(type.of)}[${key(type.key)}]`,
  keys: ({ key }, type) => `keyof(${key(type.of)})-${JSON.stringify(type.without)}`,
};

/**
 * A trait bound's key: its trait as `spelledTrait` spells it, then its arguments by `key`, then
 * where a converted trait's field was declared, as `source` spells it, where a key spells that.
 */
export function boundKeyOf(
  { trait, arguments: typeArguments, declared }: TraitBound,
  spelledTrait: (trait: Trait) => string | number,
  key: (part: Type) => string,
  source: (declared: FieldSource | undefined) => string = () => '',
): string {
  return `${spelledTrait(trait)}<${typeArguments.map((each) => key(each)).join(',')}>${source(declared)}`;
}

/**
 * `type`'s key by its kind and parts, each part keyed by `key`, each identity it names spelled by
 * `spelling`: the one structural walk of a type every key is spelled by.
 */
export function structureKeyOf(
  type: Type,
  spelling: IdentitySpelling,
  key: (each: Type) => string,
): string {
  return handlerOf(structureKeys, type)({ spelling, key }, type);
}

/**
 * A type parameter's key: its position in `positions`, else its declaration's identity, with the
 * keys it ranges over and the struct case it meets (index.ts, `TypeParameterType`).
 */
export function parameterKeyOf(
  type: TypeParameterType,
  positions: ReadonlyMap<ParameterKey, number> | undefined,
  key: (each: Type) => string,
): string {
  const position = positions?.get(type.declaration);
  if (position !== undefined) {
    return `$${position}`;
  }
  const ranging = type.memberOf === undefined ? '' : `in ${key(type.memberOf)}`;
  const meeting = type.meeting === undefined ? '' : `@${type.meeting.key}`;
  return `'${identityOf(type.declaration)}${ranging}${meeting}`;
}

function anonymousStructKeyOf(
  type: AnonymousStructType,
  key: (type: Type) => string,
): AnonymousStructKey {
  return `{${type.fields.map((field) => `${field.name}:${key(field.type)}`).join(',')}}`;
}

/**
 * The key of a function type: its kind, its parameters, each with how it is passed, its pack, its
 * context and its result.
 * The kind is keyed whole, a variable or either kind as surely as `live`, which its text leaves
 * out.
 */
function functionKeyOf(type: FunctionType, key: (type: Type) => string): string {
  const { parameters, pack, result, qualifiers, context } = functionSlots(
    type,
    (_role, child, passing) =>
      passing === undefined ? key(child) : `${passingText(passing)}${key(child)}`,
  );
  const listed = pack === undefined ? parameters : [...parameters, `...${pack}`];
  const using = context === undefined ? '' : `using${context}`;
  return `fn<${qualifiers.join(',')}>(${listed.join(',')})${using}->${result}`;
}

/** The key of an unreduced use of a type `match` alias (§4.6). */
export function useKeyOf(use: RecursiveUse, key: (type: Type) => string): string {
  return `match:${identityOf(use.declaration)}<${use.arguments.map(key).join(',')}>`;
}

/** The key of a use naming no type, with why: a type `match`'s or an associated type's. */
export function unreducedKeyOf(unreduced: UnreducedUse, key: (type: Type) => string): string {
  return unreduced.cause === 'expandsItself'
    ? `${unreduced.cause}${key(unreduced.use.of)}.${unreduced.use.name}`
    : `${unreduced.cause}${useKeyOf(unreduced.use, key)}`;
}
