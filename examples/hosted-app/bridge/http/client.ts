/**
 * HTTP's client end: a `Transport` over fetch at `base`, the example's API path (`/hosted-app/api`
 * in the page, an absolute URL in a Node test), so one implementation serves the page and the
 * scenario. server.ts is the other end and states the paths, statuses and events.
 *
 * - Pushes are read from the stream fetch gives, parsed by eventsource-parser, not by an
 *   `EventSource`, which Node lacks. Events are handled in turn, each push awaited.
 * - **A post waits for this transport's streams to be subscribed** (their response's headers, which
 *   the server writes once it listens), as an in-process `listen` subscribes at once: a push of the
 *   post's to a stream not yet listened to would reach no one.
 * - A request HTTP refused (an unknown person, a listen to a view not opened) throws, as the
 *   in-process server throws; a listen's refusal arrives after `listen` returned, so it is thrown
 *   where the stream is read: unhandled, as any other broken app is.
 */

import { EventSourceParserStream } from 'eventsource-parser/stream';
import { decodeJson, encodeJson } from 'istalang/json';
import type { Opened, PostReply, Push, Refused, Transport } from '../wire.ts';

/** The response to `url`, unless it is no 2xx. */
export async function fetched(url: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new Error(`${url} was answered ${response.status}.`);
  }
  return response;
}

/** Hands `onPush` each push the stream at `url` carries, until `stopped` aborts. */
async function readPushes(
  url: string,
  subscribed: () => void,
  onPush: (push: Push) => void | Promise<void>,
  stopped: AbortSignal,
): Promise<void> {
  try {
    const { body } = await fetched(url, { signal: stopped });
    subscribed();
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
        await onPush(decodeJson(event.value.data) as Push);
      }
    }
  } catch (error) {
    if (!stopped.aborted) {
      throw error;
    }
  } finally {
    subscribed();
  }
}

/** The server's API at `base`, over HTTP. */
export function httpTransport(base: string): Transport {
  const streams = new Set<Promise<void>>();
  const viewUrl = (person: string, view: string) =>
    `${base}/people/${encodeURIComponent(person)}/views/${encodeURIComponent(view)}`;
  return {
    open: async (person, view) =>
      decodeJson(await (await fetched(viewUrl(person, view))).text()) as Opened | Refused,
    post: async (person, view, posted) => {
      await Promise.all(streams);
      const body = encodeJson(posted);
      return decodeJson(
        await (await fetched(viewUrl(person, view), { method: 'POST', body })).text(),
      ) as PostReply;
    },
    listen: (person, view, onPush) => {
      const { promise: subscribed, resolve } = Promise.withResolvers<void>();
      streams.add(subscribed);
      const stop = new AbortController();
      // Not awaited: it reads for as long as the view is listened to; a refusal goes unhandled.
      readPushes(`${viewUrl(person, view)}/pushes`, resolve, onPush, stop.signal);
      return () => {
        streams.delete(subscribed);
        stop.abort();
      };
    },
  };
}
