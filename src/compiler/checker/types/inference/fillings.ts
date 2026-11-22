/**
 * What a type given a type parameter bounds it by (§8.1): a pack takes only a tuple, `Unit` or a
 * pack; a member parameter (`T in U`) only a type of one member of `U`, a literal of a member's base
 * as that base, a value of several members being for the caller to narrow. And what its lower
 * bounds give it to join (../fitting/join.ts): a fresh literal its base. A placeholder, a value's
 * own type, keeps it where an upper bound holds a literal of that base (§4.3), so a difference
 * tests the literal; a type argument takes the base, an upper bound refusing it chosen instead
 * (settle.ts rule 4), so no literal reaches an invariant position or a result (§8.1). For a member
 * parameter, the one member they all are.
 */

import type { Fitting } from '../fitting/fit/index.ts';
import type { Joining } from '../fitting/join.ts';
import { isOneMember } from '../fitting/member-arguments.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { literalOrBase } from '../parts/literal-types.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import { widened } from '../parts/widening.ts';
import { fillsPack, isPack } from '../type/function-types.ts';
import type { OpenKey, Type } from '../type/index.ts';
import { membersOf, openKeyType, standingParameter } from '../type/index.ts';
import { baseOf, isPrimitive } from '../type/primitives.ts';
import {
  type Bound,
  freshLiteralsIn,
  type LowerBound,
  type VariableBounds,
} from './variable-bounds.ts';

/** What `given` fills a parameter with: a type, nothing, or nothing for holding several members. */
type Filling =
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
  if (union === undefined || given.kind === 'error' || isPrimitive(given, 'Never')) {
    return { kind: 'fills', type: given };
  }
  const memberOf = (type: Type) =>
    [type, baseOf(type)].find((each) => isOneMember(union, each, fitting.memberUnionOf));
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
 * The types `lower` bounds give `variable`, as the banner says: a type argument a fresh one
 * widened; a placeholder a fresh literal as its base unless an upper bound holds a literal of that
 * base, each read on its own, so `Int - 0` beside `Int` keeps `1` though their union is `Int`.
 */
export function loweredTypes(
  variable: OpenKey,
  { lower, upper }: { readonly lower: readonly LowerBound[]; readonly upper: readonly Bound[] },
  joining: Joining,
): readonly Type[] {
  if (standingParameter(variable) !== undefined) {
    return lower.map(({ type, fresh }) =>
      fresh ? widened(type, 'joined', joining.typeRules) : type,
    );
  }
  return lower.map(({ type, fresh }) => {
    if (!(fresh && type.kind === 'literal')) {
      return type;
    }
    const kept = upper.some(
      (bound) => literalOrBase(type.value, bound.type, joining.fitting).kind === 'literal',
    );
    return kept ? type : baseOf(type);
  });
}

/** The one member a member parameter's lower bounds, of `types`, all are; undefined when they differ. */
export function sameMember(types: readonly Type[]): Type | undefined {
  const [first] = types;
  return first !== undefined && types.every((type) => sameNormalForm(type, first))
    ? first
    : undefined;
}

/**
 * Whether `type` holds a placeholder of literals written open (rules/placeholders.ts), so a type
 * argument it gives takes it widened, as one a fresh literal gives takes its base: `(1, 2)` given
 * for a `T - (0, 0)` gives `T` an `(Int, Int)` while the value keeps its literals (§8.1).
 */
export function holdsOpenLiterals(type: Type, boundsOf: (key: OpenKey) => VariableBounds): boolean {
  return openKeysIn(type).some(
    (key) => standingParameter(key) === undefined && freshLiteralsIn(boundsOf(key)).length > 0,
  );
}
