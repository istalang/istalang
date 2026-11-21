/**
 * Which two uses of a body's local a report of uses no one type allows names (proposal 21, Rule
 * 3): in code order, the later is the first whose bound leaves the uses so far with no one type,
 * and the earlier is the first of those it can't share one with alone. What a choice made now
 * settled is a use at the choice's node (role `chosen`), named as the choice; a bound no use wrote
 * counts toward both, though neither names it; advice, which an expected type gives and which only
 * advises (types/inference/bounds.ts), counts toward neither.
 *
 * - Uses have one type where their lower bounds join, an equality being both a lower and an upper
 *   bound, and the join fits every upper bound, as settling would find it
 *   (types/inference/settle.ts).
 * - A use written inside another, an argument of the call that is itself the use, is that use, so
 *   only the outermost is named.
 */

import { type Fitting, fitOf } from '../../types/fitting/fit/index.ts';
import { joiningOf, joinOf } from '../../types/fitting/join.ts';
import type { BoundUse } from '../../types/inference/variable-bounds.ts';
import { budgetHolding } from '../../types/type/type-rules.ts';

/**
 * The two uses a report names: the one with which no one type is left, and an earlier one; and the
 * bounds no use wrote, which disagree with them.
 */
export interface ConflictingUses {
  readonly earlier: BoundUse;
  readonly later: BoundUse;
  readonly unwritten: readonly BoundUse[];
}

/** The uses of `uses` a report of their disagreeing names (the banner); undefined where none do. */
export function conflictingUses(
  uses: readonly BoundUse[],
  fitting: Fitting,
): ConflictingUses | undefined {
  const unwritten = uses.filter(({ bound }) => bound.site === undefined && !bound.advice);
  const written = outermostInOrder(uses);
  for (const [index, later] of written.entries()) {
    const before = written.slice(0, index);
    if (index > 0 && !haveOneType([...unwritten, ...before, later], fitting)) {
      const apart = (use: BoundUse) => !haveOneType([...unwritten, use, later], fitting);
      const earlier = before.find(apart) ?? before[0];
      return earlier === undefined ? undefined : { earlier, later, unwritten };
    }
  }
  return undefined;
}

/**
 * Whether `uses` disagree only as a question past its budget, counted as no, makes them: with it
 * holding, they and the bounds no use wrote have one type (Rule 2), so the question is too large.
 */
export function apartOnlyPastBudget(uses: ConflictingUses, fitting: Fitting): boolean {
  const { earlier, later, unwritten } = uses;
  return haveOneType([...unwritten, earlier, later], budgetHolding(fitting));
}

/** Whether `uses` leave their variable one type (the banner). */
function haveOneType(uses: readonly BoundUse[], fitting: Fitting): boolean {
  const below = uses.filter(({ role }) => role !== 'upper').map(({ bound }) => bound.type);
  const above = uses.filter(({ role }) => role !== 'lower').map(({ bound }) => bound.type);
  if (below.length === 0) {
    return true;
  }
  const joined = joinOf(below, joiningOf(fitting));
  return joined !== undefined && above.every((type) => fitOf(joined, type, fitting) !== undefined);
}

/** The uses of `uses` written in the code, one inside another dropped, in code order. */
function outermostInOrder(uses: readonly BoundUse[]): readonly BoundUse[] {
  const written = uses.filter(({ bound }) => bound.site !== undefined);
  const inside = ({ bound }: BoundUse, { bound: other }: BoundUse) =>
    bound.site !== other.site &&
    bound.site?.span.segment === other.site?.span.segment &&
    (other.site?.span.from ?? 0) <= (bound.site?.span.from ?? 0) &&
    (bound.site?.span.to ?? 0) <= (other.site?.span.to ?? 0);
  return written
    .filter((use) => !written.some((other) => inside(use, other)))
    .sort((one, other) => (one.bound.site?.span.from ?? 0) - (other.bound.site?.span.from ?? 0));
}
