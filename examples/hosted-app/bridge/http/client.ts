/**
 * HTTP's client end: a `Transport` over fetch at `base`, the example's API path (`/hosted-app/api`
 * in the page, an absolute URL in a Node test), so one implementation serves the page and the
 * scenario. server.ts is the other end and states the paths, statuses and events.
 *
 * - Pushes are read from the stream fetch gives, parsed by eventsource-parser, not by an
 *   `EventSource`, which Node lacks. Events are handled in turn, each push awaited.
 * - **A post settles once this transport's streams have caught up with it**, as the in-process
 *   server's does: a stream has caught up to the highest `seq` it handled, a push's or a `seq`
 *   event's, and an accepted reply names the `seq` its effects reached. Without it, what a press did
 *   to another view (new props pushed to it) could be drawn after the press returned.
 * - **A post waits for this transport's streams to be subscribed** (their response's headers, which
 *   the server writes once it listens), as an in-process `listen` subscribes at once.
 * - A request HTTP refused (an unknown person, a listen to a view not opened) throws, as the
 *   in-process server throws; a listen's refusal arrives after `listen` returned, so it is thrown
 *   where the stream is read: unhandled, as any other broken app is.
 */

import { EventSourceParserStream } from 'eventsource-parser/stream';
import { read, text } from '../sync/document.ts';
import type { Opened, PostReply, Push, Refused, Transport } from '../wire.ts';

/** The response to `url`, unless it is no 2xx. */
export async function fetched(url: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new Error(`${url} was answered ${response.status}.`);
  }
  return response;
}

/** A stream this transport opened: whether the server listens yet, and how far it caught up. */
function streamProgress() {
  const subscribed = Promise.withResolvers<void>();
  let seen = 0;
  let ended = false;
  const waiting = new Set<{ readonly seq: number; readonly resolve: () => void }>();
  const release = () => {
    for (const waiter of waiting) {
      if (ended || seen >= waiter.seq) {
        waiting.delete(waiter);
        waiter.resolve();
      }
    }
  };
  return {
    subscribed: subscribed.promise,
    subscribedNow: () => subscribed.resolve(),
    /** Settles once the stream caught up with `seq`, or ended. */
    caughtUp: (seq: number) => {
      const { promise, resolve } = Promise.withResolvers<void>();
      waiting.add({ seq, resolve });
      release();
      return promise;
    },
    saw: (seq: number) => {
      seen = Math.max(seen, seq);
      release();
    },
    ended: () => {
      ended = true;
      subscribed.resolve();
      release();
    },
  };
}

type StreamProgress = ReturnType<typeof streamProgress>;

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
      // biome-ignore lint/performance/noAwaitInLoops: events are handled in the order they came.
      const event = await events?.read();
      if (event === undefined || event.done) {
        return;
      }
      if (event.value.event === 'push') {
        const push = read(event.value.data) as Push;
        await onPush(push);
        progress.saw(push.seq);
      } else if (event.value.event === 'seq') {
        progress.saw(Number(event.value.data));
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

/** The server's API at `base`, over HTTP. */
export function httpTransport(base: string): Transport {
  const streams = new Set<StreamProgress>();
  const viewUrl = (person: string, view: string) =>
    `${base}/people/${encodeURIComponent(person)}/views/${encodeURIComponent(view)}`;
  return {
    open: async (person, view) =>
      read(await (await fetched(viewUrl(person, view))).text()) as Opened | Refused,
    post: async (person, view, posted) => {
      await Promise.all([...streams].map(({ subscribed }) => subscribed));
      const response = await fetched(viewUrl(person, view), { method: 'POST', body: text(posted) });
      const reply = read(await response.text()) as PostReply;
      if (reply._type === 'Accepted') {
        await Promise.all([...streams].map((stream) => stream.caughtUp(reply.seq)));
      }
      return reply;
    },
    listen: (person, view, onPush) => {
      const progress = streamProgress();
      streams.add(progress);
      const stop = new AbortController();
      // Not awaited: it reads for as long as the view is listened to; a refusal goes unhandled.
      readPushes(`${viewUrl(person, view)}/pushes`, progress, onPush, stop.signal);
      return () => {
        streams.delete(progress);
        stop.abort();
      };
    },
  };
}
