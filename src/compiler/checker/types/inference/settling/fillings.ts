/**
 * What a type given a type parameter bounds it by (§8.1): a pack takes only a tuple, `Unit` or a
 * pack; a member parameter (`T in U`) only a type of one member of `U`, a literal of a member's
 * base as that base, a value of several members being for the caller to narrow. And what its lower
 * bounds give it to join (../../fitting/join.ts): a fresh literal its base. A placeholder, a
 * value's own type, keeps it where an upper bound holds a literal of that base (§4.3), so a
 * difference tests the literal; a type argument takes the base, an upper bound refusing it chosen
 * instead (settle.ts rule 4), so no literal reaches an invariant position or a result (§8.1). For a
 * member parameter, the one member they all are; a variable bounded by members alone fills it
 * as it stands, its being one member judged once it settles.
 */

import { openTypeBoundOf } from '../../conditions/reading/open-bounds.ts';
import type { Fitting } from '../../fitting/fit/index.ts';
import type { Joining } from '../../fitting/join.ts';
import { isOneMember } from '../../fitting/member-arguments.ts';
import type { TypedProducer } from '../../fitting/producer.ts';
import { numericEvidence } from '../../fitting/producer.ts';
import { sameNormalForm } from '../../identity/identity.ts';
import { literalOrBase } from '../../parts/literal-types.ts';
import { type Substitution, substitute } from '../../parts/substitution.ts';
import { mentionsAnyOf } from '../../parts/type-parts.ts';
import { widened } from '../../parts/widening.ts';
import { fillsPack, isPack } from '../../type/functions/function-types.ts';
import type { OpenKey, Type } from '../../type/index.ts';
import { membersOf, openKeyType, standingParameter } from '../../type/index.ts';
import { baseOf } from '../../type/literals.ts';
import { isPrimitive } from '../../type/primitives.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import type { Bound, LowerBound, VariableBounds } from '../variable-bounds.ts';

/** What `given` fills a parameter with: a type, nothing, or nothing for holding several members. */
export type Filling =
  | { readonly kind: 'fills'; readonly type: Type }
  | { readonly kind: 'none' }
  | { readonly kind: 'severalMembers' };

const fillsNothing: Filling = { kind: 'none' };

/**
 * What `given` fills `parameter` with: itself, unless `parameter` is a pack or a member
 * parameter, `union` being what its own union is so far (types/fitting/member-arguments.ts
 * `isOneMember`).
 */
export function fillingOf(
  parameter: OpenKey,
  given: Type,
  union: Type | undefined,
  fitting: Fitting,
): Filling {
  if (isPack(openKeyType(parameter)) && !fillsPack(given)) {
    return fillsNothing;
  }
  if (
    union === undefined ||
    given.kind === 'error' ||
    isPrimitive(given, 'Never') ||
    boundWithinMembers(union, given, fitting)
  ) {
    return { kind: 'fills', type: given };
  }
  const memberOf = (type: Type) =>
    [type, baseOf(type)].find((each) => isOneMember(union, each, fitting));
  const members = membersOf(given).map(memberOf);
  const [only] = members;
  if (members.length === 1 || only === undefined) {
    return only === undefined ? fillsNothing : { kind: 'fills', type: only };
  }
  return members.every((member) => member !== undefined)
    ? { kind: 'severalMembers' }
    : fillsNothing;
}

/**
 * Whether `given` is a variable bounded by members of `union` alone, so it fills a member
 * parameter as it stands and being one member is judged on what it settles to. A variable that
 * may settle outside the union is refused, or an overload's clash would hang on declaration order.
 */
function boundWithinMembers(union: Type, given: Type, fitting: Fitting): boolean {
  const bound = given.kind === 'variable' ? openTypeBoundOf(given, fitting) : undefined;
  return (
    bound !== undefined && membersOf(bound).every((member) => isOneMember(union, member, fitting))
  );
}

/**
 * What a type parameter ranges over (§8.1), which decides what its lower bounds keep and how they
 * join: one member of a union (`S in U`), some literals of one (`K: keyof(S)`, `T: Status`), the
 * literals given kept and joined into their union, or any type.
 */
export type Ranging = 'oneMember' | 'someLiterals' | 'anyType';

/**
 * The types `lower` bounds give `variable`, as the banner says: a type argument a fresh one
 * widened, but for one ranging over some literals, any other as it is `joined`; a placeholder a
 * fresh literal as its base unless an upper bound holds a literal of that base, each read on its
 * own, so `Int - 0` beside `Int` keeps `1` though their union is `Int`.
 */
export function loweredTypes(
  variable: OpenKey,
  { lower, upper }: { readonly lower: readonly LowerBound[]; readonly upper: readonly Bound[] },
  joining: Joining,
  ranging: Ranging,
): readonly TypedProducer[] {
  const isParameter = standingParameter(variable) !== undefined;
  return lower.map(({ type, fresh, joined, numeric }) => {
    const given = numericEvidence({ type, numeric }, joining.fitting);
    if (isParameter) {
      return { type: argumentGiven({ type, fresh, joined }, ranging, joining), numeric: given };
    }
    const kept =
      !fresh ||
      type.kind !== 'literal' ||
      upper.some(
        (bound) => literalOrBase(type.value, bound.type, joining.fitting).kind === 'literal',
      );
    return { type: kept ? type : baseOf(type), numeric: given };
  });
}

/** What a lower bound gives a type argument (`loweredTypes`): as `joined`, else widened unless kept. */
function argumentGiven(
  { type, fresh, joined }: Pick<LowerBound, 'type' | 'fresh' | 'joined'>,
  ranging: Ranging,
  joining: Joining,
): Type {
  const widens = ranging === 'anyType' || (fresh && ranging === 'oneMember');
  if (joined !== undefined || !widens) {
    return joined ?? type;
  }
  return widened(type, fresh ? 'joined' : 'inferred', joining.typeRules);
}

/** The one member a member parameter's lower bounds, of `types`, all are; undefined when they differ. */
export function sameMember(types: readonly Type[]): Type | undefined {
  const [first] = types;
  return first !== undefined && types.every((type) => sameNormalForm(type, first))
    ? first
    : undefined;
}

/** The type argument made by a composite holding written literals, where it holds any.
 * Only those open positions widen in a fresh composite (`(1, k)` keeps a declared `k`). */
export function writtenJoinOf(
  settled: Substitution,
  boundsOf: (key: OpenKey) => VariableBounds,
  rules: TypeRules,
): ((type: Type) => Type | undefined) | undefined {
  const written = new Map<OpenKey, Type>();
  for (const [key, type] of settled) {
    const bounds = boundsOf(key);
    if (
      standingParameter(key) === undefined &&
      bounds.lower.some((bound) => bound.fresh || bound.numeric !== undefined)
    ) {
      written.set(key, widened(type, 'joined', rules));
    }
  }
  if (written.size === 0) {
    return undefined;
  }
  const asGiven = new Map([...settled, ...written]);
  return (type) => (mentionsAnyOf(type, written) ? substitute(type, asGiven, rules) : undefined);
}
