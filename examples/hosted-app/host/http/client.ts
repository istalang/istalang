/**
 * HTTP's client end: a `Transport` over fetch at `base`, the example's API path (`/hosted-app/api`
 * in the page, an absolute URL in a Node test), so one implementation serves the page and the
 * scenario. server.ts is the other end and states the paths, statuses and headers.
 *
 * - Pushes are read from the stream fetch gives, parsed by eventsource-parser, not by an
 *   `EventSource`, which Node lacks.
 * - **A post settles once the pushes it caused are handled**, as the in-process server's does: each
 *   stream this transport opens is named (`?stream=`), and a reply's `pushes-sent` says how many
 *   pushes each named stream had been written; the post waits until its own streams have handled
 *   that many. Without it, what a press did to another view of the same person (a request they
 *   cancel, its followed view closing) could be drawn after the press returned.
 * - **A post waits for this transport's streams to be subscribed** (their response's headers, which
 *   the server writes once it listens), as an in-process `listen` subscribes at once: a post
 *   reaching the server first would push to nobody, and its reply would name no stream to wait for.
 * - A request HTTP refused (an unknown person, a listen to a view not opened) throws `HttpError`,
 *   as the in-process server throws. A listen's refusal arrives after `listen` returned, so it is
 *   thrown where the stream is read: unhandled, as any other broken app is.
 * - JSON arrives with plain numbers, which the wire allows (wire.ts `Json`).
 */

import { EventSourceParserStream } from 'eventsource-parser/stream';
import { jsonText } from '../../appkit/renderer/json.ts';
import type { Me, Push, Reply, Transport } from '../wire.ts';

/** A request HTTP answered with a status other than 2xx. */
class HttpError extends Error {
  readonly status: number;

  constructor(url: string, status: number) {
    super(`${url} was answered ${status}.`);
    this.name = 'HttpError';
    this.status = status;
  }
}

/** The response to `url`, unless it is no 2xx. */
async function fetched(url: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new HttpError(url, response.status);
  }
  return response;
}

/** A stream this transport opened: whether the server listens yet, the pushes it handled. */
interface StreamProgress {
  /** Settles once the server listens for the stream, or the stream ends. */
  readonly subscribed: Promise<void>;
  readonly subscribedNow: () => void;
  /** Settles once `count` pushes are handled, or the stream ends. */
  readonly handledThrough: (count: number) => Promise<void>;
  readonly handledOne: () => void;
  /** Releases every waiter: no more pushes will come. */
  readonly ended: () => void;
}

function streamProgress(): StreamProgress {
  const { promise: subscribed, resolve: subscribedNow } = Promise.withResolvers<void>();
  let handled = 0;
  let ended = false;
  const waiting = new Set<{ readonly count: number; readonly resolve: () => void }>();
  const release = (reached: (count: number) => boolean) => {
    for (const waiter of waiting) {
      if (reached(waiter.count)) {
        waiting.delete(waiter);
        waiter.resolve();
      }
    }
  };
  return {
    subscribed,
    subscribedNow: () => subscribedNow(),
    handledThrough: (count) => {
      if (ended || handled >= count) {
        return Promise.resolve();
      }
      const { promise, resolve } = Promise.withResolvers<void>();
      waiting.add({ count, resolve });
      return promise;
    },
    handledOne: () => {
      handled += 1;
      release((count) => handled >= count);
    },
    ended: () => {
      ended = true;
      subscribedNow();
      release(() => true);
    },
  };
}

/** Hands `onPush` each push the stream at `url` carries, until `stopped` aborts. */
async function readPushes(
  url: string,
  progress: StreamProgress,
  onPush: (push: Push) => void | Promise<void>,
  stopped: AbortSignal,
): Promise<void> {
  try {
    const { body } = await fetched(url, { signal: stopped });
    progress.subscribedNow();
    const events = body
      ?.pipeThrough(new TextDecoderStream())
      .pipeThrough(new EventSourceParserStream())
      .getReader();
    for (;;) {
      // biome-ignore lint/performance/noAwaitInLoops: pushes are handled in the order they came.
      const read = await events?.read();
      if (read === undefined || read.done) {
        return;
      }
      if (read.value.event === 'push') {
        await onPush(JSON.parse(read.value.data) as Push);
        progress.handledOne();
      }
    }
  } catch (error) {
    if (!stopped.aborted) {
      throw error;
    }
  } finally {
    progress.ended();
  }
}

/** How many pushes each stream had been written when a post was done, by its id (server.ts). */
type Sent = Readonly<Record<string, number>>;

/** Random words naming a transport's streams apart from other clients' (another tab, browser). */
const PREFIX_WORDS = 2;

/** The server's API at `base`, over HTTP. */
export function httpTransport(base: string): Transport {
  const streams = new Map<string, StreamProgress>();
  const prefix = crypto.getRandomValues(new Uint32Array(PREFIX_WORDS)).join('-');
  let opened = 0;
  const viewUrl = (person: string, view: string) =>
    `${base}/people/${encodeURIComponent(person)}/views/${encodeURIComponent(view)}`;
  return {
    post: async (person, view, body) => {
      await Promise.all([...streams.values()].map(({ subscribed }) => subscribed));
      const response = await fetched(viewUrl(person, view), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: jsonText(body),
      });
      const reply = (await response.json()) as Reply;
      const sent = JSON.parse(response.headers.get('pushes-sent') ?? '{}') as Sent;
      await Promise.all(
        Object.entries(sent).map(([id, count]) => streams.get(id)?.handledThrough(count)),
      );
      return reply;
    },
    listen: (person, view, onPush) => {
      opened += 1;
      const id = `${prefix}-${opened}`;
      const pushes = streamProgress();
      streams.set(id, pushes);
      const stop = new AbortController();
      const url = `${viewUrl(person, view)}/pushes?stream=${encodeURIComponent(id)}`;
      // Not awaited: it reads for as long as the view is listened to; a refusal goes unhandled.
      readPushes(url, pushes, onPush, stop.signal);
      return () => {
        streams.delete(id);
        stop.abort();
      };
    },
    me: async (person) => {
      const response = await fetched(`${base}/people/${encodeURIComponent(person)}/me`);
      return (await response.json()) as Me;
    },
  };
}
