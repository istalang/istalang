/**
 * What an open type (a type parameter, an inference variable, a computed type) is known to be
 * below by the bounds the program gives it (`TypeRules.openBoundOf`): the readers that take the
 * type, never its declaration, so an instantiation's or a variable's own bounds are the ones read.
 * Every open kind is read alike (`isOpaque`), from one source per case it may be, so a field's
 * entry is read as a parameter's bounds are, and a value of any of them is a value of its bound
 * (Rules 3 and 5); a difference over one is read as narrowing it (`T - None` under `T: Point?`).
 * What a bound makes of a type as a struct's key, one key or some of them (§5.2, §8.1), is read
 * here too, so the written keys and the struct-key rules ask one reader.
 */

import { isOpaque } from '../../type/computed/computed-types.ts';
import type { Condition } from '../../type/conditions/conditions.ts';
import { membersOf, type Type } from '../../type/index.ts';
import { isLiteralLike } from '../../type/literals.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import { narrowsOpen } from '../../type/value-guarantees.ts';
import { memberUnionOf, typeBoundOf, upperBoundOf } from './guarantees.ts';

/** The rules the open bounds read. */
type BoundRules = Pick<TypeRules, 'openBoundOf'>;

/**
 * The union `type` itself stands for one member of (§8.1): a member parameter's, the one it carries
 * or its declared one, its variable's, an associated type's or an entry's its bound makes one stand
 * so; undefined for any other type, a meet or a difference over one among them included, none
 * being one member itself.
 */
export function unionStoodFor(type: Type, rules: BoundRules): Type | undefined {
  return openBound(type, rules, memberUnionOf);
}

/**
 * The type an open `type` is below by its bounds' relations (`typeBoundOf`); undefined for any
 * other type, or one bounded by traits only.
 */
export function openTypeBoundOf(type: Type, rules: BoundRules): Type | undefined {
  return openBound(type, rules, typeBoundOf);
}

/** The type an open `type` is below (`upperBoundOf`): its relations', else an `any` of its traits. */
export function openUpperBoundOf(type: Type, rules: BoundRules): Type | undefined {
  return openBound(type, rules, upperBoundOf);
}

/**
 * The literals an open `type` within a union of them ranges over some of (§8.1): its bound, each
 * member a literal, a struct's opaque keys or such a type itself, as `K: keyof(S)` and
 * `T: "draft" | "sent"` are; undefined for any other type, a member parameter, one of them, among
 * them. Inference gives it the literals a call gives it, together (rule 3).
 */
export function literalSetOf(type: Type, rules: BoundRules): Type | undefined {
  if (unionStoodFor(type, rules) !== undefined) {
    return undefined;
  }
  const bound = openTypeBoundOf(type, rules);
  return bound !== undefined && membersOf(bound).every((member) => isLiteralEach(member, rules))
    ? bound
    : undefined;
}

/**
 * Whether every value of `type` is one literal each instantiation (§4.3): a literal, a struct's
 * opaque keys, or a type ranging over some literals (`literalSetOf`).
 */
export function isLiteralEach(type: Type, rules: BoundRules): boolean {
  return isLiteralLike(type) || literalSetOf(type, rules) !== undefined;
}

/**
 * The keys `key` ranges over, not being one it names: a member parameter's union, one of them per
 * instantiation, or a key set's, some of them (`keySetOf`); undefined for any other.
 */
export function keysStoodFor(key: Type, rules: BoundRules): Type | undefined {
  return unionStoodFor(key, rules) ?? keySetOf(key, rules);
}

/**
 * The keys a key set ranges over some of (§8.1): a type within a union of literals
 * (`literalSetOf`), each a key, as `K: keyof(S)` is; undefined for any other type.
 */
function keySetOf(key: Type, rules: BoundRules): Type | undefined {
  const bound = literalSetOf(key, rules);
  return bound !== undefined && membersOf(bound).every((member) => isKey(member, rules))
    ? bound
    : undefined;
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

/** What `read` makes of what an open `type` is known by; undefined for any other type. */
function openBound(
  type: Type,
  rules: BoundRules,
  read: (known: Condition) => Type | undefined,
): Type | undefined {
  return isOpaque(type) || narrowsOpen(type) ? rules.openBoundOf(type, read) : undefined;
}
