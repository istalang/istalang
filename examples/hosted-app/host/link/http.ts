/**
 * The link over HTTP (link.ts), both ends: `GET <base>` is a server-sent-events stream of frames
 * down, `POST <base>` carries one frame up. Frames are canonical JSON (`istalang/json`), so a
 * message's integers stay exact.
 *
 * - **The person is the session's**, which the platform names (`personOf`): a request it names no
 *   one for is answered 401, and nothing in a frame says who sent it.
 * - The browser reads the stream from fetch, parsed by eventsource-parser, rather than with an
 *   `EventSource`, which Node lacks, so one client serves the page and Node tests. A stream that
 *   ends is opened again after a second; the server then sends the person's views again.
 * - The browser posts frames one after another, so a view's messages reach its parent in order.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import { EventSourceParserStream } from 'eventsource-parser/stream';
import { decodeJson, encodeJson } from 'istalang/json';
import type { Frame } from './link.ts';
import type { ServerLink } from './server.ts';

const UNAUTHORIZED = 401;
const NO_CONTENT = 204;
const OK = 200;
/** How long a browser waits to open the stream again once it ended. */
const REOPEN_AFTER_MS = 1000;

/** Serves the link at `base` for whoever `personOf` says a request is from; whether it took it. */
export function serveLink(
  link: ServerLink,
  base: string,
  personOf: (request: IncomingMessage) => string | undefined,
) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<boolean> => {
    if (request.url !== base) {
      return false;
    }
    const person = personOf(request);
    if (person === undefined) {
      response.writeHead(UNAUTHORIZED).end();
    } else if (request.method === 'POST') {
      let text = '';
      for await (const chunk of request) {
        text += String(chunk);
      }
      link.received(person, decodeJson(text) as Frame);
      response.writeHead(NO_CONTENT).end();
    } else {
      response.writeHead(OK, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      const disconnect = link.connect(person, {
        send: (frame) => response.write(`data: ${encodeJson(frame)}\n\n`),
      });
      request.on('close', disconnect);
    }
    return true;
  };
}

export interface LinkOverHttp {
  readonly url: string;
  /** What each request carries of the session: its cookie or header. */
  readonly session: RequestInit;
  readonly received: (frame: Frame) => void;
  readonly stopped: AbortSignal;
  /** Hears the stream breaking, before it is opened again. */
  readonly broke: (error: unknown) => void;
}

/** A browser's link over HTTP: frames down handed to `received` until `stopped`; how it sends one up. */
export function linkOverHttp({ url, session, received, stopped, broke }: LinkOverHttp) {
  const init = { ...session, signal: stopped };
  readFrames(url, init, received, broke);
  let sent = Promise.resolve();
  return (frame: Frame): void => {
    sent = sent.then(async () => {
      await fetch(url, { ...init, method: 'POST', body: encodeJson(frame) });
    });
  };
}

async function readFrames(
  url: string,
  init: RequestInit,
  received: (frame: Frame) => void,
  broke: (error: unknown) => void,
) {
  const stopped = init.signal as AbortSignal;
  while (!stopped.aborted) {
    try {
      // biome-ignore lint/performance/noAwaitInLoops: one stream at a time, opened again once it ends.
      const { body } = await fetch(url, init);
      const events = body
        ?.pipeThrough(new TextDecoderStream())
        .pipeThrough(new EventSourceParserStream());
      for await (const event of events ?? []) {
        received(decodeJson(event.data) as Frame);
      }
    } catch (error) {
      if (stopped.aborted) {
        return;
      }
      broke(error);
    }
    await new Promise((resolve) => setTimeout(resolve, REOPEN_AFTER_MS));
  }
}
