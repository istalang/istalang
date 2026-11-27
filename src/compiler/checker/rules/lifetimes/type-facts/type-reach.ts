/**
 * Which handles a type's values hold and may come to reach, read off declarations alone (design.md
 * §5.1, §5.5): the declaration graph that stands in for code the analysis doesn't see. Whether they
 * reach a disposable at all, relevance, is the one level Sendable and Inert read
 * (types/traits/derived/sendability.ts), which this asks of each part it folds over, on the one
 * walk over what a value holds (types/properties/value-walk.ts).
 *
 * - **Handles at the grain of their declarations:** a value of a type holds some handles directly,
 *   not through another handle (`top`), and may reach others through their cells (`inner`). Type
 *   arguments are not told apart (`Slot<A>` and `Slot<B>` are one `Slot`), so the graph only ever
 *   says more than the types do, never less. What a plain function, a type parameter or an `any`
 *   value holds is any handle at all.
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { isHandleType } from '../../../types/properties/handles.ts';
import { foldValue, heldView, type ValueFold } from '../../../types/properties/value-walk.ts';
import { ownRelevance } from '../../../types/traits/derived/sendability.ts';
import type { NominalEntity, NominalType, Type } from '../../../types/type/index.ts';

/** Handles by declaration, or any handle at all. */
type Handles = 'any' | ReadonlySet<NominalEntity>;

/**
 * The handles a value of a type holds directly (`top`), and those it may reach through them
 * (`inner`); and whether it may hold a closure directly, or reach one. A closure is an object of
 * its own, which only another closure may be; what a plain one captures is no part of its type, so
 * it may reach any handle at all, while an inert one reaches nothing that matters here.
 */
export interface HandleReach {
  readonly top: Handles;
  readonly inner: Handles;
  readonly topClosures: boolean;
  readonly innerClosures: boolean;
}

/** What a value of any type at all may hold and reach: anything. */
export const anyReach: HandleReach = {
  top: 'any',
  inner: 'any',
  topClosures: true,
  innerClosures: true,
};

/**
 * What a type not known yet (a type parameter's, or one computed from it) holds: anything, as some
 * instantiation may make it; or nothing, as what a value holds whatever its instantiation is.
 */
type Unknown = 'anything' | 'nothing';

/** The handles values of `type` hold and may reach (the declaration graph's answer for it). */
export function handleReachOf(
  checker: CheckerContext,
  type: Type,
  unknown: Unknown = 'anything',
): HandleReach {
  const { top, inner } = foldValue(heldView(checker), type, reachFold(checker, unknown));
  if (top.any) {
    return anyReach;
  }
  if (top.closures || inner.any || inner.closures) {
    return {
      top: top.handles,
      inner: 'any',
      topClosures: top.closures,
      innerClosures: true,
    };
  }
  return {
    top: top.handles,
    inner: inner.handles,
    topClosures: false,
    innerClosures: false,
  };
}

/** Whether a value reaching `holder`'s inner handles may reach what `value` holds at its top. */
export function mayReach(holder: HandleReach, value: HandleReach): boolean {
  return meet(holder.inner, value.top) || (holder.innerClosures && value.topClosures);
}

/** Whether two values may hold one handle, or one closure, directly. */
export function mayAlias(first: HandleReach, second: HandleReach): boolean {
  return meet(first.top, second.top) || (first.topClosures && second.topClosures);
}

/** Whether two values may reach one handle or closure, at any depth. */
export function mayShare(first: HandleReach, second: HandleReach): boolean {
  const firstAll = {
    handles: union(first.top, first.inner),
    closures: first.topClosures || first.innerClosures,
  };
  const secondAll = {
    handles: union(second.top, second.inner),
    closures: second.topClosures || second.innerClosures,
  };
  return meet(firstAll.handles, secondAll.handles) || (firstAll.closures && secondAll.closures);
}

function union(first: Handles, second: Handles): Handles {
  return first === 'any' || second === 'any' ? 'any' : entitiesOf(first, second);
}

/**
 * The handles of `first` and of `second`, each once: either set itself where the other is empty or
 * the same.
 */
function entitiesOf(
  first: ReadonlySet<NominalEntity>,
  second: ReadonlySet<NominalEntity>,
): ReadonlySet<NominalEntity> {
  if (second.size === 0 || first === second) {
    return first;
  }
  return first.size === 0 ? second : new Set([...first, ...second]);
}

/** Whether two handle sets may share a handle. */
function meet(first: Handles, second: Handles): boolean {
  if (first === 'any') {
    return second === 'any' || second.size > 0;
  }
  if (second === 'any') {
    return first.size > 0;
  }
  for (const each of first) {
    if (second.has(each)) {
      return true;
    }
  }
  return false;
}

/** Whether two handle reaches say alike, for an entry's cutoff. */
export function sameHandleReach(first: HandleReach, second: HandleReach): boolean {
  return (
    sameHandles(first.top, second.top) &&
    sameHandles(first.inner, second.inner) &&
    first.topClosures === second.topClosures &&
    first.innerClosures === second.innerClosures
  );
}

function sameHandles(first: Handles, second: Handles): boolean {
  if (first === 'any' || second === 'any') {
    return first === second;
  }
  return first.size === second.size && [...first].every((each) => second.has(each));
}

/**
 * What a value holds at one level: any handle at all, a part not known yet making it so; else
 * handles by declaration, and whether a closure.
 */
interface Held {
  readonly any: boolean;
  readonly handles: ReadonlySet<NominalEntity>;
  readonly closures: boolean;
}

/** What a value holds at its top, and through its handles' cells, at any depth. */
interface Reached {
  readonly top: Held;
  readonly inner: Held;
}

/** What a level holding nothing says. */
const holdsNone: Held = { any: false, handles: new Set(), closures: false };

/** What a part holding no handle, no closure and no type not known yet holds. */
const reachesNone: Reached = { top: holdsNone, inner: holdsNone };

/** What a value that is the handle `handle` holds at its top: that handle. */
function handleReached(handle: NominalType): Reached {
  return { ...reachesNone, top: { ...holdsNone, handles: new Set([handle.entity]) } };
}

/** Two levels' holdings together. */
function bothHeld(first: Held, second: Held): Held {
  return {
    any: first.any || second.any,
    handles: entitiesOf(first.handles, second.handles),
    closures: first.closures || second.closures,
  };
}

/**
 * The fold of what a value holds into the handles it reaches (the banner): a handle at its top,
 * whose cells hold its inner reach; a closure, for a plain function; any at all for a type
 * parameter or an `any` value, or, with `unknown` nothing, nothing for a type known only per
 * instantiation. A recursive value type holds nothing more where it recurs.
 */
function reachFold(checker: CheckerContext, unknown: Unknown): ValueFold<Reached> {
  return {
    // A handle reached again through cells is reached still, a parent pointer, its cells walked
    // once.
    again: (part) => (isHandleType(part) ? handleReached(part) : reachesNone),
    own: (part) => {
      if (isHandleType(part)) {
        return handleReached(part);
      }
      const own = ownRelevance(checker, part);
      const top =
        part.kind === 'function'
          ? { ...holdsNone, closures: own !== 'no' }
          : { ...holdsNone, any: own === 'yes' || (own === 'depends' && unknown === 'anything') };
      return { ...reachesNone, top };
    },
    join: (first, second) => ({
      top: bothHeld(first.top, second.top),
      inner: bothHeld(first.inner, second.inner),
    }),
    // A function holds nothing, and a part saying anything of reaching a disposable itself says
    // all its type does; a handle's cells are walked, as its inner reach.
    enters: (part) =>
      isHandleType(part) || (part.kind !== 'function' && ownRelevance(checker, part) === 'no'),
    through: (part, held) =>
      isHandleType(part) ? { top: holdsNone, inner: bothHeld(held.top, held.inner) } : held,
    settled: ({ top }) => top.any,
  };
}
