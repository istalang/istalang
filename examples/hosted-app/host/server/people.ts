/**
 * What the server knows of people: the views moved to each, and the browsers each has connected,
 * which it tells of their views and of the messages their views are sent (server.ts).
 *
 * - Every change to a person's views sends their browsers the whole list again, each view with its
 *   snapshot: one event, which a browser reconciles with what it runs, instead of one per change.
 * - **A retired view stays in the store, marked**: its snapshot stays in the executor's store, which
 *   can't forget an instance, so the mark is what keeps the server from ever running it.
 */

import type { SSEStreamingApi } from 'hono/streaming';
import { encodeJson } from 'istalang/json';
import type { InstanceStore } from 'istalang/store';
import type { Message, MovedView, MovedViews, ViewSnapshot } from '../executor/messages.ts';

/** A moved view, and whether its parent retired it. */
export interface StoredView extends MovedView {
  readonly retired?: true;
}

/** Where the server keeps moved views: a `Map` in memory, or one the composition root persists. */
export type ViewStore = Pick<Map<string, StoredView>, 'get' | 'set' | 'values'>;

/** The people's views in `views`, their snapshots in the executor's `store`. */
export function peopleOf(views: ViewStore, store: InstanceStore) {
  const browsers = new Map<string, Set<SSEStreamingApi>>();
  const live = (name: string) => {
    const view = views.get(name);
    return view?.retired === true ? undefined : view;
  };
  const viewsOf = (person: string): readonly MovedView[] =>
    [...views.values()].filter((view) => view.retired !== true && view.person === person);
  const listOf = (person: string) =>
    encodeJson(
      viewsOf(person).map((view): ViewSnapshot => {
        const snapshot = store.readSnapshot(view.name);
        if (snapshot === undefined) {
          throw new Error(`The moved view ${view.name} has no snapshot.`);
        }
        return { ...view, snapshot };
      }),
    );
  const tell = (person: string, event: 'views' | 'message', data: string) => {
    for (const browser of browsers.get(person) ?? []) {
      browser.writeSSE({ event, data }).catch(() => browser.abort());
    }
  };
  const movedViews: MovedViews = {
    add: (view) => {
      views.set(view.name, view);
      tell(view.person, 'views', listOf(view.person));
    },
    retire: (name) => {
      const view = live(name);
      if (view !== undefined) {
        views.set(name, { ...view, retired: true });
        tell(view.person, 'views', listOf(view.person));
      }
    },
    has: (name) => views.get(name) !== undefined,
  };
  return {
    movedViews,
    /** The live view `name`, or none. */
    live,
    viewsOf,
    /** Tells the browsers of the person a view is moved to of a message for it; whether one is. */
    sendToView: (message: Message): boolean => {
      const view = live(message.to);
      if (view !== undefined) {
        tell(view.person, 'message', encodeJson(message));
      }
      return view !== undefined;
    },
    /** Serves `browser` the events of `person` until it closes. */
    serve: async (person: string, browser: SSEStreamingApi) => {
      const connected = browsers.get(person) ?? new Set();
      browsers.set(person, connected.add(browser));
      await browser.writeSSE({ event: 'views', data: listOf(person) });
      await new Promise((closed) => browser.onAbort(() => closed(undefined)));
      connected.delete(browser);
    },
  };
}
