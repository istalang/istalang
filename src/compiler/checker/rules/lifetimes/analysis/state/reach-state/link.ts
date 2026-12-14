/**
 * A write into a holder, at the reach state (index.ts): what reaches the holder comes to reach what
 * is written, through what it comes to the holder through (via.ts), and what the written value
 * relates to what it reaches through.
 */

import type { NodeId } from '../node-numbering.ts';
import type { ReachState } from './index.ts';
import { type Trace, through, type Via } from './via.ts';

/**
 * What reaches `holder`, or holds it, comes to reach `value`, written into its cell, or, not
 * `exact`, into one it reaches, which what shares with it may reach too; with `inside`, only what
 * `value` reaches, as when a part of its value is written there, so it reaches some of what
 * `value` was read out of, whether or not a node for the part is still live. It holds none of
 * `apart`, values `value` aliases that hold more than it does; and all through what `via` says.
 */
export function link(
  reach: ReachState,
  holder: NodeId,
  value: NodeId,
  {
    exact,
    inside,
    apart,
    via,
  }: {
    exact: boolean;
    inside: boolean;
    apart?: ReadonlySet<NodeId> | undefined;
    via?: Via;
  },
): void {
  const reaching = reach
    .live()
    .filter(
      (each) =>
        each === holder ||
        reach.reaches(each, holder) ||
        reach.aliases(each, holder) ||
        (!exact && reach.shares(each, holder)),
    );
  const reached = [
    ...(inside
      ? []
      : [value, ...reach.aliasesOf(value).filter((each) => apart?.has(each) !== true)]),
    ...reach.reachedFrom(value),
  ];
  for (const each of reaching) {
    const premise = through(via, premiseOf(reach, { each, holder, exact }));
    if (inside) {
      reach.addWhole(each, value);
    }
    for (const target of reached) {
      reach.addReach(each, target, through(premise, viaOf(reach.heldBy(value, target))));
    }
    reach.addShare(each, value, premise);
    for (const target of reach.sharesOf(value)) {
      reach.addShare(each, target, through(premise, reach.sharedVia(value, target)));
    }
  }
  if (reach.isEscaped(holder)) {
    reach.escape(value);
  }
}

/**
 * How what comes to `holder` (`each`, by holding it, or, not `exact`, sharing with it) comes:
 * plainly, or through what via.ts traces.
 */
function premiseOf(
  reach: ReachState,
  {
    each,
    holder,
    exact,
  }: { readonly each: NodeId; readonly holder: NodeId; readonly exact: boolean },
): Via {
  const held = each === holder ? 'plain' : reach.heldBy(each, holder);
  if (held !== false) {
    return viaOf(held);
  }
  return exact ? undefined : reach.sharedVia(each, holder);
}

/** What a holding is through; none where it is plain. */
function viaOf(held: 'plain' | Trace | false): Via {
  return held === 'plain' || held === false ? undefined : held;
}
