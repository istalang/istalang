/**
 * Struct keys (§5.2, §8.1, §10.2): `keyof(S)`, the type of the field a key names, `S[K]`, and mapped
 * struct types, each reduced once what it is built from is known (types/type/type-rules.ts). One
 * home, so `keyof`, mapped types, field loops, struct comprehensions, rest patterns and `s[k]` read
 * keys alike; a type's keys and the type of the field a key names are read in
 * fields/field-types.ts, over the rules here.
 *
 * - A struct type is a struct declaration's, not shared or extern, or a shape (§8.1). Its keys are
 *   its fields' names as String literals, in the name order every struct's fields are in (§5.2).
 * - A struct type not known yet, a type parameter with a struct constraint or a type computed from
 *   one, has the literals its constraints name beside one opaque type for every other key (a
 *   `KeysType`), so a written key fits `keyof(S)` as a union member does, and the keys a field
 *   loop's other pass, a rest or a mapped entry leaves are the same type with more names left out.
 * - A key is one literal, a union of them, a member type parameter of keys (one key per
 *   instantiation), or the opaque other keys. Several keys name the union of their fields' types;
 *   a key not known yet names an opaque field, meeting what every field it may name meets.
 * - A mapped struct type's keys are its parameter's union less the names its braces give fields
 *   (`mappedKeys`), so its value is checked once for those keys, never for a field written beside
 *   it. Once they are String literals, it is the shape of its named fields and one field per key.
 * - A field loop's body is checked once per key a literal names and once for the keys not known
 *   yet (`fieldPassesOver`), as a mapped type's value is.
 */

import type { TypeParameter } from '../../../syntax/declarations/type-parameters.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../syntax/expressions/index.ts';
import type { Pattern } from '../../../syntax/patterns/index.ts';
import { parentOf } from '../../../syntax/tree/traversal.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { StructType } from '../../../syntax/types/structs.ts';
import type { BodyContext } from '../../contexts/body-context.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { KeySource } from '../../surface/checked-field.ts';
import { unionOf } from '../algebra/index.ts';
import { typeKeys } from '../identity/type-keys.ts';
import { membersOf, namesOneType, type StructValueType, type Type } from '../type/index.ts';
import { literalType } from '../type/literals.ts';
import { errorType, isPrimitive } from '../type/primitives.ts';

/**
 * Whether `type` is a struct type (§8.1): a struct declaration's, not shared or extern, or a shape.
 */
export function isStructType(type: Type): type is StructValueType {
  return (
    type.kind === 'anonymous' ||
    (type.kind === 'nominal' && type.entity.declaration.kind === 'StructDeclaration')
  );
}

/**
 * The names a struct type's fields have as keys, a String literal's value; undefined for others.
 */
export function keyName(key: Type): string | undefined {
  return key.kind === 'literal' && typeof key.value === 'string' ? key.value : undefined;
}

/**
 * The literal keys in visitation order and the symbolic domain left for a single generic pass.
 * A meet may contribute opaque keys from several owners, each with its own exclusions.
 */
export function partitionKeys(keys: Type) {
  const named: { readonly name: string; readonly key: Type }[] = [];
  const remaining: Type[] = [];
  for (const key of membersOf(keys)) {
    const name = keyName(key);
    if (name !== undefined) {
      named.push({ name, key });
    } else if (!isPrimitive(key, 'Never')) {
      remaining.push(key);
    }
  }
  return { named, remaining };
}

/** Keep the supplied order of named keys before the row's remaining domain. */
export function rowKeys(
  checker: CheckerContext,
  names: readonly string[],
  without: readonly string[],
  remainder?: Type,
): Type {
  const keys: Type[] = names.filter((name) => !without.includes(name)).map(literalType);
  if (remainder !== undefined) {
    keys.push(remainder);
  }
  return unionOf(keys, checker.typeRules);
}

/**
 * `keys` without those `names` names: a literal left out, and every opaque other keys' leaving the
 * names out too. A member parameter can't leave one out, so it stays.
 */
export function withoutKeys(checker: CheckerContext, keys: Type, names: readonly string[]): Type {
  if (names.length === 0) {
    return keys;
  }
  const left = membersOf(keys).flatMap((member): Type[] => {
    const name = keyName(member);
    if (name !== undefined) {
      return names.includes(name) ? [] : [member];
    }
    return member.kind === 'keys'
      ? [checker.typeRules.keysOf(member.of, [...member.without, ...names])]
      : [member];
  });
  return unionOf(left, checker.typeRules);
}

/**
 * The keys of a mapped entry (§5.2): its parameter's `union`, less every name the braces `holding`
 * it give a field of their own.
 */
function mappedKeys(checker: CheckerContext, holding: StructType, union: Type): Type {
  const named = holding.fields.flatMap((field) =>
    field.kind === 'FieldDeclaration' ? [field.name.text] : [],
  );
  return withoutKeys(checker, union, named);
}

/**
 * The union the member parameter `parameter` stands for one member of, resolved where it is
 * declared (§8.1); a mapped entry's less the names its braces give fields (`mappedKeys`).
 * Undefined for any other parameter; the error type where it names a member parameter, one type
 * with no members to choose from (`namesMemberParameter`): a mistake its declaration reports
 * (5135), after which its uses report nothing more, and nothing follows it round a cycle.
 * Its union is resolved as `resolve` says: where it is written, or in a pass binding a loop's key.
 */
export function declaredMemberUnionOf(
  checker: CheckerContext,
  parameter: TypeParameter,
  resolve: (node: TypeNode) => Type = (node) =>
    checker.resolveType(checker.moduleOf(parameter), node),
): Type | undefined {
  if (parameter.memberOf === undefined) {
    return undefined;
  }
  const union = resolve(parameter.memberOf);
  if (namesOneType(union)) {
    return errorType;
  }
  const module = checker.moduleOf(parameter);
  const tree = checker.inputs.treeOf(module);
  const entry = parentOf(tree, parameter);
  const holding = entry?.kind === 'MappedField' ? parentOf(tree, entry) : undefined;
  return holding?.kind === 'StructType' ? mappedKeys(checker, holding, union) : union;
}

/**
 * Whether the member parameter `parameter` is written of a type standing for one type already
 * (`S in S`, `A in B, B in A`, `K in W.Mode`): a mistake (§8.1).
 */
export function namesMemberParameter(checker: CheckerContext, parameter: TypeParameter): boolean {
  return (
    parameter.memberOf !== undefined &&
    namesOneType(checker.resolveType(checker.moduleOf(parameter), parameter.memberOf))
  );
}

/**
 * The keys `key` may be, each one key: a union's members, a member parameter's union's, at any
 * depth (§8.1); anything else, itself.
 */
export function keyMembers(checker: CheckerContext, key: Type): readonly Type[] {
  return membersOf(key).flatMap((member) => {
    const union = checker.fitting.memberUnionOf(member);
    return union === undefined ? [member] : keyMembers(checker, union);
  });
}

/**
 * Whether every key `key` may be is one of `keys`: a literal among them, other keys leaving out at
 * least what one of them does, a member parameter whose every member is, and `Never`, none.
 */
export function isKeyWithin(checker: CheckerContext, key: Type, keys: Type): boolean {
  const among = membersOf(keys);
  return membersOf(key).every((member) => {
    if (member.kind === 'error' || isPrimitive(member, 'Never')) {
      return true;
    }
    if (member.kind === 'keys') {
      return among.some(
        (each) =>
          each.kind === 'keys' &&
          typeKeys.typeKey(each.of) === typeKeys.typeKey(member.of) &&
          each.without.every((name) => member.without.includes(name)),
      );
    }
    const union = checker.fitting.memberUnionOf(member);
    return (
      among.some((each) => typeKeys.typeKey(each) === typeKeys.typeKey(member)) ||
      (union !== undefined && isKeyWithin(checker, union, keys))
    );
  });
}

/**
 * The struct the value of `value` is a key of, as checked: its type a struct's keys, or a member
 * parameter within them, or a field loop's key, a name of the struct it runs over (§11.2), or a
 * member parameter `K in keyof(S)` named as a value, a loop's over a type's keys among them; else
 * undefined. A String literal compared with it is a key of that struct too (§5.2).
 */
export function keyOwnerOfValue(
  context: Pick<BodyContext, 'entityOf' | 'typeOf' | 'resolveType'>,
  value: Expression,
): KeySource | undefined {
  const bare = unparenthesized(value);
  const entity = bare.kind === 'Identifier' ? context.entityOf(bare) : undefined;
  const keys =
    entity?.kind === 'type' && entity.declaration.kind === 'TypeParameter'
      ? entity.declaration.memberOf
      : undefined;
  if (keys !== undefined) {
    return context.resolveType(keys);
  }
  if (entity?.kind === 'variable' && entity.owner.kind === 'FieldHeader') {
    const { key, subject } = entity.owner;
    const inKey =
      key.span.segment === entity.name.span.segment &&
      key.span.from <= entity.name.span.from &&
      entity.name.span.to <= key.span.to;
    return inKey ? { kind: 'keyof', of: context.typeOf(subject) } : undefined;
  }
  return context.typeOf(value);
}

/**
 * Records each String literal `pattern` compares the whole subject with, through `|` and `as`, as
 * a key of the struct `owner` (§5.2).
 */
export function recordPatternKeys(
  context: Pick<BodyContext, 'recordKey'>,
  pattern: Pattern,
  owner: KeySource | undefined,
): void {
  if (owner === undefined) {
    return;
  }
  switch (pattern.kind) {
    case 'LiteralPattern':
      context.recordKey(pattern.value, owner);
      return;
    case 'OrPattern':
      for (const alternative of pattern.alternatives) {
        recordPatternKeys(context, alternative, owner);
      }
      return;
    case 'AsPattern':
      recordPatternKeys(context, pattern.pattern, owner);
      return;
    default:
      return;
  }
}
