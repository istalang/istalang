/**
 * Which two uses of a body's local a report of uses no one type allows names (proposal 21, Rule
 * 3): in code order, the later is the first whose bound leaves the uses so far with no one type,
 * and the earlier is the first of those it can't share one with alone; a first use leaving none on
 * its own, as one holding the local inside itself does, names no pair. What a choice made now
 * settled is a use at the choice's node (role `chosen`), named as the choice; a bound no use wrote
 * counts toward both, though neither names it; advice, which an expected type gives and which only
 * advises (types/inference/system/bounding/bounds/index.ts), counts toward neither.
 *
 * - Uses have one type where the system takes their bounds together and settles the local on
 *   them (types/inference/system/uses.ts): one definition, the one settling the local uses.
 * - A use written inside another, an argument of the call that is itself the use, is that use, so
 *   only the outermost is named; but a choice made now inside an argument (`xs[0] + 1` in
 *   `h(xs[0] + 1, &xs, none)`) is a use of its own, decided before the call around it is: uses are
 *   ordered by where they end, which is code order for uses side by side.
 * - What a use inside another bounds still counts, at its own place and named at the outermost:
 *   `b.put(["s"])` returned as a `Bag<Int>` bounds the local at the call from the result's type
 *   and with `"s"` at `["s"]`, and dropping the inner bound left the disagreement unnamed (5100).
 *   The earlier use named is another written use, never the same one.
 */

import type { Fitting } from '../../../types/fitting/fit/index.ts';
import { Inference } from '../../../types/inference/infer.ts';
import type { Settling } from '../../../types/inference/settling/settle.ts';
import { type BoundUse, isAdvice } from '../../../types/inference/variable-bounds.ts';
import type { OpenKey } from '../../../types/type/index.ts';
import { budgetHolding } from '../../../types/type/type-rules.ts';

/**
 * The two uses a report names: the one with which no one type is left, and an earlier one; and the
 * bounds no use wrote, which disagree with them.
 */
export interface ConflictingUses {
  readonly local: JudgedLocal;
  readonly earlier: BoundUse;
  readonly later: BoundUse;
  readonly unwritten: readonly BoundUse[];
}

/** A body local's variable, how it settles, and what values fit by, as its uses are judged. */
export interface JudgedLocal {
  readonly variable: OpenKey;
  readonly settling: Settling;
  readonly fitting: Fitting;
}

/** The uses of `uses` a report of their disagreeing names (the banner); undefined where none do. */
export function conflictingUses(
  local: JudgedLocal,
  uses: readonly BoundUse[],
): ConflictingUses | undefined {
  const haveOneType = (judged: readonly BoundUse[]) => settles(local, judged, local.fitting);
  const unwritten = uses.filter(({ bound }) => bound.site === undefined && !isAdvice(bound));
  const written = namedAtOutermost(uses);
  for (const [index, later] of written.entries()) {
    const before = written.slice(0, index);
    if (!haveOneType([...unwritten, ...before, later])) {
      const apart = (use: BoundUse) => !haveOneType([...unwritten, use, later]);
      const others = before.filter(({ bound }) => bound.site !== later.bound.site);
      const earlier = others.find(apart) ?? others[0];
      return earlier === undefined ? undefined : { local, earlier, later, unwritten };
    }
  }
  return undefined;
}

/**
 * Whether `uses` disagree only as a question past its budget, counted as no, makes them: with it
 * holding, they and the bounds no use wrote have one type (Rule 2), so the question is too large.
 */
export function apartOnlyPastBudget(uses: ConflictingUses): boolean {
  const { local, earlier, later, unwritten } = uses;
  return settles(local, [...unwritten, earlier, later], budgetHolding(local.fitting));
}

/**
 * Whether `uses` leave `local` one type (the banner), judged on a system of its own as `fitting`
 * fits, its variable settled as the local's own settling says.
 */
function settles(
  { variable, settling }: JudgedLocal,
  uses: readonly BoundUse[],
  fitting: Fitting,
): boolean {
  return new Inference([variable], fitting).settlesOn(variable, uses, settling);
}

/**
 * The uses of `uses` written in the code, in the order they are decided (the banner), each named at
 * the outermost use it is written in, unless it is a choice made now: an outermost use's own bound
 * first, then those inside it, so what an inner one adds is judged after what the use itself says.
 */
function namedAtOutermost(uses: readonly BoundUse[]): readonly BoundUse[] {
  const written = uses.filter(({ bound }) => bound.site !== undefined);
  const inside = ({ bound }: BoundUse, { bound: other }: BoundUse) =>
    bound.site !== other.site &&
    bound.site?.span.segment === other.site?.span.segment &&
    (other.site?.span.from ?? 0) <= (bound.site?.span.from ?? 0) &&
    (bound.site?.span.to ?? 0) <= (other.site?.span.to ?? 0);
  const isChoice = ({ role, bound }: BoundUse) => role === 'equal' && bound.chosen === true;
  const outermost = (use: BoundUse): BoundUse => {
    const around = isChoice(use) ? undefined : written.find((other) => inside(use, other));
    return around === undefined ? use : outermost(around);
  };
  const end = ({ bound }: BoundUse) => bound.site?.span.to ?? 0;
  const placed = written.map((use) => ({ use, outer: outermost(use) }));
  return placed
    .sort(
      (one, other) =>
        end(one.outer) - end(other.outer) ||
        Number(one.use !== one.outer) - Number(other.use !== other.outer) ||
        end(one.use) - end(other.use),
    )
    .map(({ use, outer }) =>
      use === outer
        ? use
        : ({ ...use, bound: { ...use.bound, site: outer.bound.site } } as BoundUse),
    );
}
