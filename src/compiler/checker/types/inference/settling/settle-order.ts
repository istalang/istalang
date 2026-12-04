/**
 * The order settling takes a system's variables in (settle.ts `settleAll`): a variable settles
 * after those its bounds mention and those below it with bounds of their own, so a variable bounded
 * only through another settles from what that one settled to; those waiting on each other settle in
 * the order declared.
 */

import type { Substitution } from '../../parts/substitution.ts';
import { openKeysIn } from '../../parts/type-parts.ts';
import type { OpenKey } from '../../type/index.ts';
import { hasBounds, mentionedBy, type Related, type VariableBounds } from '../variable-bounds.ts';
import type { SettlingView } from './settle.ts';

/**
 * Which of `pending` settles next: the first whose bounds mention nothing pending and which either
 * is related to nothing pending or has bounds of its own; else the first whose bounds mention
 * nothing pending; else the first. A variable related to another (`U <: T`) and bounded only
 * through it thus settles after it, so `outer(empty(), 1)` settles `T` by `1` and then `U` by `T`.
 */
export function nextToSettle(
  pending: ReadonlySet<OpenKey>,
  view: SettlingView,
  given: Substitution,
): OpenKey | undefined {
  const isPending = (other: OpenKey, candidate: OpenKey) =>
    other !== candidate && pending.has(other);
  const waitsOn = (candidate: OpenKey) => {
    const taken = given.get(candidate);
    return taken === undefined ? mentionedBy(view.boundsOf(candidate)) : openKeysIn(taken);
  };
  const closed = (candidate: OpenKey) =>
    !waitsOn(candidate).some((other) => isPending(other, candidate));
  // A variable settles after those below it with bounds of their own (`ownBoundedBelow`); one with
  // none settles from what those it is related to settled to.
  const ready = (candidate: OpenKey) =>
    closed(candidate) &&
    (given.has(candidate) ||
      ((hasOwnBounds(view.boundsOf(candidate)) ||
        !relatives(view.relatedOf(candidate)).some((other) => isPending(other, candidate))) &&
        !ownBoundedBelow(candidate, view).some((other) => isPending(other, candidate))));
  return firstOf(pending, ready) ?? firstOf(pending, closed) ?? firstOf(pending, () => true);
}

/** The first of `items`, in order, that `passes`. */
function firstOf<Item>(items: Iterable<Item>, passes: (item: Item) => boolean): Item | undefined {
  for (const item of items) {
    if (passes(item)) {
      return item;
    }
  }
  return undefined;
}

/**
 * Whether `bounds` hold a bound of their variable's own, which a variable above it waits for it to
 * settle by: any but an item apart's (../variable-bounds.ts), which bounds nothing settling reads
 * first, its variable settling from above.
 */
function hasOwnBounds(bounds: VariableBounds): boolean {
  return hasBounds({ ...bounds, lower: bounds.lower.filter(({ isApart }) => isApart !== true) });
}

/**
 * The variables below `parameter` with bounds of their own, which it settles after, as they hand it
 * what they settle to.
 */
function ownBoundedBelow(
  parameter: OpenKey,
  view: Pick<SettlingView, 'boundsOf' | 'relatedOf'>,
): readonly OpenKey[] {
  return view.relatedOf(parameter).below.filter((other) => hasOwnBounds(view.boundsOf(other)));
}

/**
 * What settling `parameter` waits on (`settleAll`): the variables its bounds mention, and those
 * below it with bounds of their own (`ownBoundedBelow`).
 */
export function waitedOn(
  parameter: OpenKey,
  view: Pick<SettlingView, 'boundsOf' | 'relatedOf'>,
): readonly OpenKey[] {
  return [...mentionedBy(view.boundsOf(parameter)), ...ownBoundedBelow(parameter, view)];
}

/** The parameters `related` names. */
function relatives({ below, above }: Related): readonly OpenKey[] {
  return [...below, ...above];
}
