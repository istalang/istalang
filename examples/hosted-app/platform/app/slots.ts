/**
 * Where the platform finds the app's slots (contract/app.ista `App`, the build's `app`): an action by
 * name, and the key of a page's view for one person. Pages, actions, schedules and the rules are the
 * platform's extension points.
 *
 * A page has no code showing it, so it opens in a context of its own per person, keyed
 * `page:<page>:<person>`, which is also its view's key.
 */

import type { PersonId, ViewKey } from '../../bridge/contract.ts';
import type { Build } from '../../bridge/program/world.ts';

/** The start key of the app's action `name`. */
export function actionRun(build: Build, name: string): string {
  const action = build.app.actions[name];
  if (action === undefined) {
    throw new Error(`The app has no action ${name}.`);
  }
  return action.run;
}

/** The key of a page's view for one person. */
export const pageView = (page: string, person: PersonId): ViewKey => `page:${page}:${person}`;

/** The page `view` is the key of for `person`, if it is one. */
export function pageOf(view: ViewKey, person: PersonId): string | undefined {
  const [kind, page, whose] = view.split(':');
  return kind === 'page' && whose === person ? page : undefined;
}
