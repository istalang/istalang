/**
 * Where the platform shows a person's views: the names it gives the contexts it starts, and a view's
 * place as its listing says (contract/mailbox.ista `Listing`). The page and the routes that start
 * contexts read both from here.
 */

import type { MovedView } from '../../host/executor/messages.ts';

const SERVICE = 'service:';

/** The context of `person`'s page `page`, started once. */
export const pageContext = (page: string, person: string) => `page:${page}:${person}`;

/** A new context of `person`'s service `service`. */
export const serviceContext = (service: string, person: string) =>
  `${SERVICE}${service}:${person}:${crypto.randomUUID()}`;

/** Whether the context named `name` is a service's, whose views the chat shows. */
export const isServiceContext = (name: string) => name.startsWith(SERVICE);

export type Place = 'Here' | 'Todo' | 'Following';

interface Listing {
  readonly title: string;
  readonly place: { readonly _type: Place };
}

export const listingOf = (view: MovedView) => view.listing as Listing;

/** The views of `views` placed at `place`. */
export const placedAt = (views: readonly MovedView[], place: Place) =>
  views.filter((view) => listingOf(view).place._type === place);
