/**
 * Struct keys (§5.2, §8.1, §10.2): `keyof(S)`, the type of the field a key names, `S[K]`, and
 * mapped struct types, each reduced once what it is built from is known (types/type/type-rules.ts).
 * One home, so `keyof`, mapped types, field loops, struct comprehensions, rest patterns and `s[k]`
 * read keys alike; a type's keys and the type of the field a key names are read in
 * fields/field-types.ts, over the rules here.
 *
 * - A struct type is a struct declaration's, not shared or extern, or an anonymous struct (§8.1).
 *   Its keys are its fields' names as String literals, in the name order every struct's fields are
 *   in (§5.2).
 * - A struct type not known yet, a type parameter with a struct constraint or a type computed from
 *   one, has the literals its constraints name beside its opaque keys less those literals
 *   (`keyof(S) - "id"`, a difference of a `KeysType`), so a written key fits `keyof(S)` as a union
 *   member does, and the keys a field loop's other pass, a rest or a mapped entry leaves are the
 *   same difference with more names left out, as a written one is.
 * - A key is one literal, a union of them, a member type parameter of keys (one key per
 *   instantiation), or the opaque other keys. Several keys name the union of their fields' types;
 *   a key not known yet names an opaque field, meeting what every field it may name meets.
 * - A mapped struct type's keys are its parameter's union less the names its braces give fields
 *   (constructs/declarations/conditions/resolve.ts), so its value is checked once
 *   for those keys, never for a field written beside it. Once they are String literals, it is the
 *   anonymous struct of its named fields and one field per key.
 * - A field loop's body is checked once per key a literal names and once for the keys not known
 *   yet (`fieldPassesOver`), as a mapped type's value is.
 */

import { namesTypeParameter } from '../../../../binder/entities/index.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../../syntax/expressions/index.ts';
import type { Pattern } from '../../../../syntax/patterns/index.ts';
import { writtenMemberOf } from '../../../../syntax/types/conditions.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { KeySource } from '../../../surface/fields/checked-keys.ts';
import type { AlgebraRules } from '../../algebra/algebra-rules.ts';
import { differenceOf, unionOf } from '../../algebra/index.ts';
import { openTypeBoundOf, unionStoodFor } from '../../conditions/reading/open-bounds.ts';
import { typeKeys } from '../../identity/type-keys/index.ts';
import { opaqueKeysOf } from '../../type/computed/computed-types.ts';
import { membersOf, type StructValueType, type Type } from '../../type/index.ts';
import { keyName, literalType } from '../../type/literals.ts';
import { isPrimitive, neverType } from '../../type/primitives.ts';
import type { TypeRules } from '../../type/type-rules.ts';

/** What reading a key's bounds reads of the program's rules. */
type BoundRules = Pick<TypeRules, 'openBoundOf'>;

/**
 * Whether `type` is a struct type (§8.1): a struct declaration's, not shared or extern, or an
 * anonymous struct.
 */
export function isStructType(type: Type): type is StructValueType {
  return (
    type.kind === 'anonymous' ||
    (type.kind === 'nominal' && type.entity.declaration.kind === 'StructDeclaration')
  );
}

/**
 * Whether `type` is a struct type whose fields aren't known yet (§5.2): one spreading a type not known
 * yet, known by its row's shape as a type parameter is by its condition (../conditions/known.ts);
 * the one test, which the checker's `openSpreadOf` asks first.
 */
export function isOpenStruct(checker: Pick<CheckerContext, 'fieldNamesOf'>, type: Type): boolean {
  return isStructType(type) && checker.fieldNamesOf(type) === undefined;
}

/**
 * The literal keys in visitation order and the symbolic domain left for a single generic pass.
 * A meet may contribute opaque keys from several owners, each leaving out only its own names, so
 * the domain left leaves out every literal's: no instance visits a named field twice.
 */
export function partitionKeys(checker: CheckerContext, keys: Type) {
  const named: { readonly name: string; readonly key: Type }[] = [];
  const opaque: Type[] = [];
  for (const key of membersOf(keys)) {
    const name = keyName(key);
    if (name === undefined) {
      opaque.push(key);
    } else {
      named.push({ name, key });
    }
  }
  const others = withoutKeys(
    checker.typeRules,
    unionOf(opaque, checker.typeRules),
    named.map(({ name }) => name),
  );
  return { named, remaining: membersOf(others).filter((key) => !isPrimitive(key, 'Never')) };
}

/**
 * `keys` without those `names` names: a literal left out, and every opaque other keys' leaving the
 * names out too. A member parameter can't leave one out, so it stays.
 */
export function withoutKeys(rules: AlgebraRules, keys: Type, names: readonly string[]): Type {
  if (names.length === 0) {
    return keys;
  }
  const left = unionOf(names.map(literalType), rules);
  const kept = membersOf(keys).map((member) => {
    const name = keyName(member);
    if (name !== undefined) {
      return names.includes(name) ? neverType : member;
    }
    // Opaque keys leave the names out as a difference (§4.2); a member parameter can't.
    return opaqueKeysOf(member) === undefined ? member : differenceOf(member, left, rules);
  });
  return unionOf(kept, rules);
}

/**
 * The keys `key` ranges over, not being one it names: a member parameter's union, one of them per
 * instantiation, or a key set's, some of them (`keySetOf`); undefined for any other.
 */
function keysStoodFor(key: Type, rules: BoundRules): Type | undefined {
  return unionStoodFor(key, rules) ?? keySetOf(key, rules);
}

/**
 * The keys a key set ranges over some of (§8.1): an open type bounded `within` keys, as
 * `K: keyof(S)` is, never one member of them; undefined for any other type.
 */
export function keySetOf(key: Type, rules: BoundRules): Type | undefined {
  if (unionStoodFor(key, rules) !== undefined) {
    return undefined;
  }
  const bound = openTypeBoundOf(key, rules);
  return bound !== undefined &&
    isStructKeys(bound) &&
    membersOf(bound).every((member) => isKey(member, rules))
    ? bound
    : undefined;
}

/**
 * Whether `keys` are a struct's, `keyof(S)` as written or opaque, not a union of String literals
 * alone: `T: "draft" | "sent"` stands for a type within that union, never some of a struct's keys.
 */
function isStructKeys(keys: Type): boolean {
  return (
    keys.alias?.kind === 'keyof' ||
    membersOf(keys).some((member) => opaqueKeysOf(member) !== undefined)
  );
}

/**
 * Whether `key` is a key (§5.2): a String literal, `Never`, a struct's opaque keys, one ranging
 * over keys (`keysStoodFor`), or a key less others (`"id" - K`).
 */
export function isKey(key: Type, rules: BoundRules): boolean {
  switch (key.kind) {
    case 'literal':
      return typeof key.value === 'string';
    case 'keys':
      return true;
    case 'difference':
      return membersOf(key.of).every((member) => isKey(member, rules));
    case 'primitive':
      return key.name === 'Never';
    default:
      return keysStoodFor(key, rules) !== undefined;
  }
}

/**
 * The keys `key` may be, each one key: a union's members, the union a member parameter or a key
 * set ranges over's, at any depth (§8.1); anything else, itself.
 */
export function keyMembers(checker: CheckerContext, key: Type): readonly Type[] {
  return membersOf(key).flatMap((member) => {
    const union = keysStoodFor(member, checker.typeRules);
    return union === undefined ? [member] : keyMembers(checker, union);
  });
}

/**
 * Whether every key `key` may be is one of `keys`: a literal among them, other keys leaving out at
 * least what one of them does, one ranging over keys within them, a key less others whose left is,
 * and `Never`, none.
 */
export function isKeyWithin(checker: CheckerContext, key: Type, keys: Type): boolean {
  const among = membersOf(keys);
  return membersOf(key).every((member) => {
    if (member.kind === 'error' || isPrimitive(member, 'Never')) {
      return true;
    }
    const opaque = opaqueKeysOf(member);
    if (opaque !== undefined) {
      const left = new Set(opaque.minus.map((each) => typeKeys.typeKey(each)));
      return among.some((each) => {
        const other = opaqueKeysOf(each);
        return (
          other !== undefined &&
          typeKeys.typeKey(other.keys.of) === typeKeys.typeKey(opaque.keys.of) &&
          other.minus.every((name) => left.has(typeKeys.typeKey(name)))
        );
      });
    }
    if (among.some((each) => typeKeys.typeKey(each) === typeKeys.typeKey(member))) {
      return true;
    }
    const union =
      member.kind === 'difference' ? member.of : keysStoodFor(member, checker.typeRules);
    return union !== undefined && isKeyWithin(checker, union, keys);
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
  const keys = namesTypeParameter(entity) ? writtenMemberOf(entity.declaration) : undefined;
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
