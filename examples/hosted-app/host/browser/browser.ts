/**
 * A person's browser: an executor running the views moved to them, over `localStorage`, talking to
 * the server's `/messages` with fetch (server/server.ts).
 *
 * - **Views come as a list**: on every `views` event it runs those it lacks from their snapshots and
 *   forgets those no longer listed (retired, maybe while it was away), with what they spawned here
 *   (their modals, named below them, `<view>/<n>`). A view it already runs keeps its own state: the
 *   server's copy is only the view's first.
 * - **Messages up are posted one after another**, so a view's reach its parent in order; one that
 *   fails is reported and the next is posted still. The event stream is opened again a second after
 *   it ends or is refused.
 * - It binds only the externs the page gives it (`externs`, such as the kit's toast): a view takes
 *   its data as props, and moves nothing.
 */

import { EventSourceParserStream } from 'eventsource-parser/stream';
import { decodeJson, encodeJson } from 'istalang/json';
import { atom, readonlyType } from 'nanostores';
import { createExecutor, type ExecutorOptions } from '../executor/executor.ts';
import type { HostExterns } from '../executor/externs.ts';
import type { Message, MovedView, ViewSnapshot } from '../executor/messages.ts';
import { localStorageStore } from './local-storage.ts';

export interface BrowserOptions
  extends Omit<ExecutorOptions, 'store' | 'externs' | 'forward' | 'movedViews'> {
  /** The page's externs every view may call, by key. */
  readonly externs?: HostExterns;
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
  const views = atom<readonly MovedView[]>([]);
  let posted = Promise.resolve();
  const executor = createExecutor({
    ...options,
    store,
    externs: () => options.externs ?? {},
    forward: (message: Message) => {
      posted = posted
        .then(async () => {
          await request({ method: 'POST', body: encodeJson(message) });
        })
        .catch((error: unknown) => failed(message.from, String(error)));
    },
  });
  const listed = (snapshots: readonly ViewSnapshot[]) => {
    const moved = snapshots.map(({ snapshot, ...view }) => view);
    for (const { name, snapshot } of snapshots.filter((view) => !executor.has(view.name))) {
      executor.adopt(name, snapshot);
    }
    for (const name of store
      .instances()
      .filter((each) => !moved.some((view) => isWithin(each, view.name)))) {
      executor.forget(name);
    }
    views.set(moved);
  };
  readEvents(
    request,
    stopped.signal,
    (event, data) =>
      event === 'views' ? listed(data as ViewSnapshot[]) : executor.send(data as Message),
    (error) => failed(person, `The server's events broke off: ${String(error)}`),
  );
  return {
    executor,
    /** The views moved to the person, as the server last listed them: read, or listened to. */
    views: readonlyType(views),
    close: () => stopped.abort(),
  };
}

/** Whether the instance `name` is `view` or one it spawned, at any depth: the runtime names a child `<parent>/<n>`. */
const isWithin = (name: string, view: string) => name === view || name.startsWith(`${view}/`);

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

/** Hands each event of the server's stream to `received`, opening it again until `stopped`. */
async function readEvents(
  request: () => Promise<Response>,
  stopped: AbortSignal,
  received: (event: string | undefined, data: unknown) => void,
  broke: (error: unknown) => void,
) {
  while (!stopped.aborted) {
    try {
      // biome-ignore lint/performance/noAwaitInLoops: one stream at a time, opened again once it ends.
      const { body } = await request();
      // Closing hangs up: the stream is cancelled, so the server lets go of the connection.
      const events = body
        ?.pipeThrough(new TextDecoderStream(), { signal: stopped })
        .pipeThrough(new EventSourceParserStream());
      for await (const { event, data } of events ?? []) {
        received(event, decodeJson(data));
      }
    } catch (error) {
      if (stopped.aborted) {
        return;
      }
      broke(error);
    }
    await new Promise((reopen) => setTimeout(reopen, REOPEN_AFTER_MS));
  }
}
