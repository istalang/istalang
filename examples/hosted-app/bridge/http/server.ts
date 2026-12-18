/**
 * HTTP's server end: the server's `Transport` as a Node request handler, mounted at the example's
 * API path (`/hosted-app/api`, server.ts), which the mount strips, so paths here start at `/people`.
 * client.ts is the other end; the paths and statuses below are the contract between the two.
 *
 * - `GET /people/:person/views/:view` → `Opened` or `Refused`; `POST` the same path a `Posted` →
 *   its `PostReply`. `Refused` and `Stale` are 200s: outcomes, not failed requests. Bodies are
 *   `istalang/json`'s text both ways (sync/document.ts), so every integer stays exact.
 * - `GET /people/:person/views/:view/pushes` → an event stream: a `push` event per push, and after
 *   every post a `seq` event to every stream, naming the `seq` the server reached, so a client knows a
 *   stream that got no push of that post's has still caught up with it. 409 for a document the person
 *   never opened.
 * - An unknown person is a 404. A path not listed here goes to `next`, as every other error does.
 * - The person rides in the path, so the push stream needs no headers: an `EventSource` reads it too.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import { text as readBody } from 'node:stream/consumers';
import { UnknownPerson } from '../seam.ts';
import { NotOpened, type Server } from '../server/index.ts';
import { read, text } from '../sync/document.ts';
import type { Posted } from '../wire.ts';

/** A Node request handler, as Connect (and so Vite's server) mounts one. */
export type RequestHandler = (
  request: IncomingMessage,
  response: ServerResponse,
  next: (error?: unknown) => void,
) => void;

export interface Call {
  readonly request: IncomingMessage;
  readonly response: ServerResponse;
}

// The statuses the API answers with.
export const OK = 200;
const NOT_FOUND = 404;
const CONFLICT = 409;

/** The status each error a request can make is answered with. */
const errorStatus = (error: unknown): number | undefined =>
  (error instanceof UnknownPerson && NOT_FOUND) ||
  (error instanceof NotOpened && CONFLICT) ||
  undefined;

export function sendJson(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(text(value));
}

/** The named groups `path` matches in the call's path, if it does, decoded; one unmatched left out. */
export function matched(
  path: RegExp,
  { request }: Call,
): Readonly<Record<string, string | undefined>> | undefined {
  const groups = path.exec(new URL(request.url ?? '/', 'http://localhost').pathname)?.groups;
  const found = Object.entries(groups ?? {}).filter(([, value]) => value !== undefined);
  return (
    groups && Object.fromEntries(found.map(([name, value]) => [name, decodeURIComponent(value)]))
  );
}

const viewPath = /^\/people\/(?<person>[^/]+)\/views\/(?<view>[^/]+)(?<pushes>\/pushes)?$/u;

/** Answers the call if its path is one of the API's; whether it was. */
async function answered(
  server: Server,
  streams: Set<ServerResponse>,
  call: Call,
): Promise<boolean> {
  const { request, response } = call;
  const { person, view, pushes } = matched(viewPath, call) ?? {};
  if (person === undefined || view === undefined) {
    return false;
  }
  if (pushes === undefined && request.method === 'GET') {
    sendJson(response, OK, await server.open(person, view));
  } else if (pushes === undefined && request.method === 'POST') {
    const reply = await server.post(person, view, read(await readBody(request)) as Posted);
    sendJson(response, OK, reply);
    if (reply._type === 'Accepted') {
      for (const stream of streams) {
        stream.write(`event: seq\ndata: ${reply.seq}\n\n`);
      }
    }
  } else if (pushes !== undefined && request.method === 'GET') {
    const unlisten = server.listen(person, view, (push) => {
      const { promise, resolve } = Promise.withResolvers<void>();
      response.write(`event: push\ndata: ${text(push)}\n\n`, () => resolve());
      return promise;
    });
    streams.add(response);
    request.on('close', () => {
      unlisten();
      streams.delete(response);
    });
    response.writeHead(OK, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    response.flushHeaders();
  } else {
    return false;
  }
  return true;
}

/**
 * A request handler answering what `answer` takes (whether it took the call), any other path left
 * to `next`; an unknown person answered 404, a listen before an open 409, every other error `next`'s.
 */
export function handlerOf(answer: (call: Call) => Promise<boolean>): RequestHandler {
  return (request, response, next) => {
    answer({ request, response }).then(
      (done) => {
        if (!done) {
          next();
        }
      },
      (error: unknown) => {
        const status = errorStatus(error);
        if (status === undefined) {
          next(error);
          return;
        }
        sendJson(response, status, { error: error instanceof Error ? error.message : status });
      },
    );
  };
}

/** `server` served over HTTP. */
export function httpHandler(server: Server): RequestHandler {
  const streams = new Set<ServerResponse>();
  return handlerOf((call) => answered(server, streams, call));
}
