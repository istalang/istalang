/**
 * What the server knows of people: the views moved to each, and the browsers each has connected,
 * which it tells of their views and of the messages their views are sent (server.ts).
 *
 * - Every change to a person's views sends their browsers the whole list again, each view with its
 *   snapshot: one event, which a browser reconciles with what it runs, instead of one per change.
 * - **A retired view is let go of**: off its person's list, its snapshot forgotten (`forget`).
 * - Views live in memory: persistence across a server restart is out of scope.
 */

import type { SSEStreamingApi } from 'hono/streaming';
import { encodeJson } from 'istalang/json';
import type { InstanceStore } from 'istalang/store';
import type { Message, MovedView, MovedViews, ViewSnapshot } from '../executor/messages.ts';

/** The people's views, their snapshots in `store`; `forget` lets go of a retired one's. */
export function peopleOf(
  store: Pick<InstanceStore, 'readSnapshot'>,
  forget: (name: string) => void,
) {
  const views = new Map<string, MovedView>();
  const browsers = new Map<string, Set<SSEStreamingApi>>();
  const { write, sent, disconnected } = countedWrites((person) => browsers.get(person) ?? []);
  const viewsOf = (person: string): readonly MovedView[] =>
    [...views.values()].filter((view) => view.person === person);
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
      write(browser, event, data);
    }
  };
  const movedViews: MovedViews = {
    add: (view) => {
      views.set(view.name, view);
      tell(view.person, 'views', listOf(view.person));
    },
    retire: (name) => {
      const view = views.get(name);
      if (view !== undefined) {
        views.delete(name);
        forget(name);
        tell(view.person, 'views', listOf(view.person));
      }
    },
    has: (name) => views.has(name),
  };
  return {
    movedViews,
    /** The events written to a person's browsers connected now, which they count as they read. */
    sent,
    /** The live view `name`, or none. */
    live: (name: string) => views.get(name),
    viewsOf,
    /** Tells the browsers of the person a view is moved to of a message for it; whether one is. */
    sendToView: (message: Message): boolean => {
      const view = views.get(message.to);
      if (view !== undefined) {
        tell(view.person, 'message', encodeJson(message));
      }
      return view !== undefined;
    },
    /** Serves `browser` the events of `person` until it closes. */
    serve: async (person: string, browser: SSEStreamingApi) => {
      const connected = browsers.get(person) ?? new Set();
      browsers.set(person, connected.add(browser));
      await write(browser, 'views', listOf(person));
      await new Promise((closed) => browser.onAbort(() => closed(undefined)));
      connected.delete(browser);
      disconnected(browser);
    },
  };
}

/** Events written to browsers, counted per connected browser, so the tests see none is in flight. */
function countedWrites(browsersOf: (person: string) => Iterable<SSEStreamingApi>) {
  const written = new Map<SSEStreamingApi, number>();
  return {
    write: (browser: SSEStreamingApi, event: 'views' | 'message', data: string) => {
      written.set(browser, (written.get(browser) ?? 0) + 1);
      return browser.writeSSE({ event, data }).catch(() => browser.abort());
    },
    /** The events written to `person`'s browsers connected now. */
    sent: (person: string) =>
      [...browsersOf(person)].reduce((sum, browser) => sum + (written.get(browser) ?? 0), 0),
    disconnected: (browser: SSEStreamingApi) => written.delete(browser),
  };
}
