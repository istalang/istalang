/**
 * The member of an expected union a value is built as (§4.2), by what the value can be: a value with
 * no type of its own says which types it takes (`Admits`), and goes into the union as the one member
 * among them (`memberTaken`), which expected/index.ts then takes apart.
 */

import type { Type } from '../../type/index.ts';
import { unfolded } from '../../type/recursive-types.ts';

/**
 * `admits`, taking as well a type whose value it is built as (constructs/expressions/postponed.ts):
 * what a recursive type unfolds to, and a union of whose members it takes one, at any depth, as the
 * value is then built as that member: `[1, [2]]` takes `Json`, and `((1, none), 2)` takes `((Int,
 * Int?) | String, Int)`. Unfolding ends, since a guarded alias reaches itself only inside another
 * type (§4.6).
 */
export function takingUnfolded(accepts: Admits): Admits {
  const taking: Admits = (expected, isOpen) => {
    if (accepts(expected, isOpen)) {
      return true;
    }
    const target = unfolded(expected);
    return target.kind === 'union'
      ? target.members.some((member) => taking(member, isOpen))
      : target !== expected && taking(target, isOpen);
  };
  return taking;
}

/**
 * The member of `expected`, a union, a value `admits` says it can be is built as (§4.2): the one
 * member `admits` takes, a part being found taking nothing, at any depth, so a lambda against an
 * optional function is the function, and one against `T | Thunk<T>` the `Thunk<T>`; `prefer` picks
 * among several. `expected` itself where none or several are taken, which fitting then judges.
 */
export function memberTaken(
  expected: Type,
  admits: Admits,
  prefer: (taking: readonly Type[]) => readonly Type[] = (taking) => taking,
): Type {
  const union = unfolded(expected);
  if (union.kind !== 'union') {
    return expected;
  }
  const taking = union.members.filter((member) => admits(member, () => false));
  const preferred = taking.length > 1 ? prefer(taking) : taking;
  const [only] = preferred;
  return preferred.length === 1 && only !== undefined
    ? memberTaken(only, admits, prefer)
    : expected;
}

/**
 * Whether a placeholder's expression can be a value of `bound` (i2-scope.md §3), where a part
 * `isOpen` says mentions a variable can be anything.
 */
export type Admits = (bound: Type, isOpen: (part: Type) => boolean) => boolean;
