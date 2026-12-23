/**
 * A placeholder's upper bound as the member of a union its expression is built as (§4.2,
 * i2-scope.md §3): the expression is checked against that member (`memberTaken`, the one rule both
 * read), so the placeholder never goes into a member fitting would choose from what is known of
 * it so far. A lambda's bound by its written parameters (`writtenInputs`) has a context of none,
 * though it takes its member's: into `T | Thunk<T>`, `Thunk<T>` with a `using` clause, fitting
 * would make it `T`'s own value.
 */

import { type Admits, memberTaken } from '../../../../fitting/expected/member-taken.ts';
import type { BoundUse } from '../../../variable-bounds.ts';

/** `use`, an upper bound of a variable that `admits`, bounding it by the member it is built as. */
export function builtMemberUse(admits: Admits | undefined, use: BoundUse): BoundUse {
  if (admits === undefined || use.role !== 'upper') {
    return use;
  }
  const type = memberTaken(use.bound.type, admits);
  return type === use.bound.type ? use : { ...use, bound: { ...use.bound, type } };
}
