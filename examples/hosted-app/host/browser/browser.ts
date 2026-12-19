/**
 * A person's browser: an executor running the views moved to them, over `localStorage`, talking to
 * the server's `/messages` with fetch (server/server.ts).
 *
 * - **Views come as a list**: on every `views` event it runs those it lacks from their snapshots and
 *   forgets those no longer listed (retired, maybe while it was away). A view it already runs keeps
 *   its own state: the server's copy is only the view's first.
 * - **Messages up are posted one after another**, so a view's reach its parent in order; one that
 *   fails is reported and the next is posted still. The event stream is opened again a second after
 *   it ends or is refused.
 * - It binds no platform extern: a view takes its data as props, and moves nothing.
 */

import { EventSourceParserStream } from 'eventsource-parser/stream';
import { decodeJson, encodeJson } from 'istalang/json';
import { createExecutor, type ExecutorOptions } from '../executor/executor.ts';
import { type Busy, inSequence } from '../executor/in-sequence.ts';
import type { Message, MovedView, ViewSnapshot } from '../executor/messages.ts';
import { localStorageStore } from './local-storage.ts';

export interface BrowserOptions
  extends Omit<ExecutorOptions, 'store' | 'externs' | 'forward' | 'movedViews'> {
  readonly storage: Storage;
  readonly person: string;
  /** The server's `/messages`. */
  readonly url: string;
  /** What every request carries of the session: its cookie or header. */
  readonly session?: RequestInit;
  readonly fetch?: typeof fetch;
}

const REOPEN_AFTER_MS = 1000;

export function connectBrowser(options: BrowserOptions) {
  const { builds, storage, person, failed } = options;
  const store = localStorageStore(storage, [...builds.values()], person);
  const stopped = new AbortController();
  const request = requester(options, stopped.signal);
  let views: readonly MovedView[] = [];
  const listeners = new Set<() => void>();
  const posts = inSequence((from, error) => failed(from, String(error)));
  const executor = createExecutor({
    ...options,
    store,
    externs: () => ({}),
    forward: (message: Message) => {
      posts.run(message.from, async () => {
        await request({ method: 'POST', body: encodeJson(message) });
      });
    },
  });
  const listed = (snapshots: readonly ViewSnapshot[]) => {
    views = snapshots.map(({ snapshot, ...view }) => view);
    for (const { name, snapshot } of snapshots.filter((view) => !executor.has(view.name))) {
      executor.adopt(name, snapshot);
    }
    for (const name of store
      .instances()
      .filter((each) => !views.some((view) => view.name === each))) {
      executor.forget(name);
    }
    for (const listener of listeners) {
      listener();
    }
  };
  const stream = readEvents(
    request,
    stopped.signal,
    (event, data) =>
      event === 'views' ? listed(data as ViewSnapshot[]) : executor.send(data as Message),
    (error) => failed(person, `The server's events broke off: ${String(error)}`),
  );
  return {
    executor,
    /** The views moved to the person, as the server last listed them. */
    views: () => views,
    /** Has `listener` called whenever the views are listed again; gives its removal. */
    onViews: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close: () => stopped.abort(),
    person,
    /** The events read from the server's stream open now, as the server counts them written. */
    received: stream.received,
    // Nothing runs here, nothing waits to be posted, and the stream isn't still opening.
    ...together(executor, posts, stream),
  };
}

/** `parts` as one: idle once none of them is busy, though one's work may give another more. */
export function together(...parts: readonly Busy[]): Busy {
  const busy = () => parts.some((part) => part.busy());
  return {
    busy,
    idle: async () => {
      do {
        // biome-ignore lint/performance/noAwaitInLoops: one part's work may give another more.
        await Promise.all(parts.map((part) => part.idle()));
      } while (busy());
    },
  };
}

/** Requests to the server's `/messages`, with the session, until `stopped`; refused unless OK. */
function requester({ url, session, fetch: fetched = fetch }: BrowserOptions, stopped: AbortSignal) {
  return async (init: RequestInit = {}) => {
    const response = await fetched(url, { ...session, ...init, signal: stopped });
    if (!response.ok) {
      throw new Error(`${url} answered ${response.status}.`);
    }
    return response;
  };
}

/**
 * Hands each event of the server's stream to `received`, opening it again until `stopped`. It is
 * busy while the stream opens, and counts the events it read since.
 */
function readEvents(
  request: () => Promise<Response>,
  stopped: AbortSignal,
  received: (event: string | undefined, data: unknown) => void,
  broke: (error: unknown) => void,
) {
  let opened = Promise.withResolvers<void>();
  let opening = true;
  let read = 0;
  const open = () => {
    opening = false;
    opened.resolve();
  };
  stopped.addEventListener('abort', () => {
    read = 0;
    open();
  });
  (async () => {
    while (!stopped.aborted) {
      try {
        read = 0;
        // biome-ignore lint/performance/noAwaitInLoops: one stream at a time, opened again once it ends.
        const { body } = await request();
        // Closing hangs up: the stream is cancelled, so the server lets go of the connection.
        const events = body
          ?.pipeThrough(new TextDecoderStream(), { signal: stopped })
          .pipeThrough(new EventSourceParserStream());
        for await (const { event, data } of events ?? []) {
          read += 1;
          received(event, decodeJson(data));
          open();
        }
      } catch (error) {
        if (stopped.aborted) {
          return;
        }
        broke(error);
      }
      open();
      await new Promise((reopen) => setTimeout(reopen, REOPEN_AFTER_MS));
      opened = Promise.withResolvers<void>();
      opening = true;
    }
  })();
  return {
    received: () => read,
    busy: () => opening,
    idle: () => opened.promise,
  } satisfies Busy & { readonly received: () => number };
}
