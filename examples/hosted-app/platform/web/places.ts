/**
 * Where the platform shows a person's views, as each view's listing says (contract/mailbox.ista
 * `Listing`): a page's pane, the chat, To do, Following.
 */

import type { MovedView } from '../../host/executor/messages.ts';

export type Place = 'Here' | 'Page' | 'Todo' | 'Following';

interface Listing {
  readonly title: string;
  readonly place: { readonly _type: Place; readonly name?: string };
}

export const listingOf = (view: MovedView) => view.listing as Listing;

/** The views of `views` placed at `place`. */
export const placedAt = (views: readonly MovedView[], place: Place) =>
  views.filter((view) => listingOf(view).place._type === place);

/** The views of `app`'s page `page`. */
export const pageViews = (views: readonly MovedView[], app: string, page: string) =>
  placedAt(views, 'Page').filter((view) => view.app === app && listingOf(view).place.name === page);
