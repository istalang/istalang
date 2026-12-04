/**
 * The type a literal takes where a type is expected (§4.3): its literal type only where the
 * expected type asks for one, else its base, so a mutable `s` initialized with `"draft"` is a `String`. Construction,
 * since checking an expression and inferring a type argument both build the type here.
 */

import type { AlgebraRules } from '../algebra/algebra-rules.ts';
import { unionOf } from '../algebra/index.ts';
import { unionStoodFor } from '../conditions/reading/open-bounds.ts';
import { unfolded } from '../type/computed-types.ts';
import { type LiteralValue, membersOf, type Type } from '../type/index.ts';
import { baseOf, literalBase, literalType } from '../type/literals.ts';
import { singleElement } from '../type/tuples.ts';
import type { TypeRules } from '../type/type-rules.ts';

/**
 * The type a literal of `value` has where `expected` is expected (§4.3): its literal type where a
 * literal type of its base is expected, or a union holding one, or a difference taking one away
 * (`Int - 0`), or a type standing for one member (a member parameter, a member-bounded associated
 * type), each of whose instantiations is one member (§8.1), each also as the element of a
 * one-element tuple the literal converts into (§4.5), so `3` keeps `3` for a `(Int,) - (0,)`;
 * else its base, as a mutable binding would use.
 */
export function literalOrBase(
  value: LiteralValue,
  expected: Type | undefined,
  rules: Pick<TypeRules, 'knownBoundsOf'>,
): Type {
  const literal = literalType(value);
  const base = baseOf(literal);
  const isOfBase = (member: Type) =>
    member.kind === 'literal' && literalBase(member.value) === literalBase(value);
  const literalExpected = reachedByTupling(expected ?? base).some(
    (member) =>
      unionStoodFor(member, rules) !== undefined ||
      isOfBase(member) ||
      (member.kind === 'difference' && reachedByTupling(member.minus).some(isOfBase)),
  );
  return literalExpected ? literal : base;
}

/** The members of `type`, and of each one-element tuple's element, which a value tupled meets. */
function reachedByTupling(type: Type): readonly Type[] {
  return membersOf(unfolded(type)).flatMap((member) => {
    const element = singleElement(member);
    return element === undefined ? [member] : [member, ...membersOf(element)];
  });
}

/**
 * The type a literal of `value` has where `expected` is expected while inferring (§4.3, §8.1), a
 * member parameter's union read through `substituted`, what inferring has found so far: its literal
 * type where a literal type of its base is expected, or a union holding one, or a member parameter
 * whose union holds one; its base otherwise.
 */
export function literalTypeWhileInferring(
  value: LiteralValue,
  expected: Type,
  substituted: (type: Type) => Type,
  rules: AlgebraRules,
): Type {
  const taking = membersOf(expected).flatMap((member) => {
    const union = unionStoodFor(member, rules);
    return union === undefined ? [member] : membersOf(substituted(union));
  });
  return literalOrBase(value, unionOf(taking, rules), rules);
}
