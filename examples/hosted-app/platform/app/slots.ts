/**
 * The key of a page's view for one person, and the page a key names. Pages, actions, schedules and the rules are the
 * platform's extension points.
 *
 * A page has no code showing it, so it opens in a context of its own per person, keyed
 * `page:<page>:<person>`, which is also its view's key.
 */

import type { PersonId, ViewKey } from '../../bridge/contract.ts';

/** The key of a page's view for one person. */
export const pageView = (page: string, person: PersonId): ViewKey => `page:${page}:${person}`;

/** The page `view` is the key of for `person`, if it is one. */
export function pageOf(view: ViewKey, person: PersonId): string | undefined {
  const [kind, page, whose] = view.split(':');
  return kind === 'page' && whose === person ? page : undefined;
}
