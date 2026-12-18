/**
 * Where the app's views land in the mock platform (contract/places.ista `Place`): a person's Inbox, or
 * the chat of whoever started the call that placed it.
 *
 * - A view placed for an Inbox has its audience settled once, as it is placed, by the app's rule:
 *   `TurnsIn` takes turns between the role's members, counted per audience (rules.ts `settle`).
 * - Each view is kept as the bridge last told of it (bridge/seam.ts `viewChanged`): its title, its
 *   props, whether it is released.
 * - A chat view reaches whoever started the context that placed it, which the bridge recorded; a
 *   schedule's run has no starter, so what it places `Here` reaches nobody.
 */

import { encodeJson } from 'istalang/json';
import type { Json, ViewKey } from '../bridge/contract.ts';
import type { PlacedView } from '../bridge/seam.ts';
import type { Rules } from './app/rules.ts';
import type { Member } from './installation.ts';

/** Where the code placed a view (contract/places.ista `Place`). */
export type Place =
  | { readonly _type: 'Here' }
  | {
      readonly _type: 'Inbox';
      readonly to: Json;
      readonly following: boolean;
      readonly remind: Json;
    };

/** A view the app placed, as the platform keeps it. */
export interface Shown {
  readonly view: ViewKey;
  readonly placed: PlacedView;
  readonly place: Place;
  /** An Inbox view's audience, settled when placed. */
  readonly settled?: Json;
  /** The times of the reminders raised for it, in milliseconds since the epoch, in order. */
  readonly reminders: bigint[];
}

export function inboxOf(rules: Rules) {
  const shown = new Map<ViewKey, Shown>();
  /** How many views each audience was given before, by its JSON text. */
  const turns = new Map<string, number>();
  const reaches = async (view: Shown, member: Member): Promise<boolean> => {
    if (view.place._type === 'Here') {
      return view.placed.starter === member.person.id;
    }
    return view.settled !== undefined && (await rules.reaches(view.settled, member));
  };
  return {
    shown,
    reaches,
    /** Whether the view at `key` is placed, and reaches `member`. */
    reachesAt: async (key: ViewKey, member: Member) => {
      const view = shown.get(key);
      return view !== undefined && (await reaches(view, member));
    },
    /** Keeps `view` as the bridge last told of it; one heard of first is settled. */
    viewChanged: async (view: ViewKey, placed: PlacedView): Promise<void> => {
      const known = shown.get(view);
      if (known !== undefined) {
        shown.set(view, { ...known, placed });
        return;
      }
      const place = placed.place as Place;
      if (place._type === 'Here') {
        shown.set(view, { view, placed, place, reminders: [] });
        return;
      }
      const audience = encodeJson(place.to);
      const turn = turns.get(audience) ?? 0;
      turns.set(audience, turn + 1);
      const settled = await rules.settle(place.to, turn);
      shown.set(view, { view, placed, place, settled, reminders: [] });
    },
  };
}

export type Inbox = ReturnType<typeof inboxOf>;
