/**
 * HTTP's server end: the server's `Transport` as a Node request handler, mounted at the example's
 * API path (`/hosted-app/api`, server.ts), which the mount strips, so paths here start at `/people`.
 * client.ts is the other end; the paths and statuses below are the contract between the two.
 *
 * - `POST /people/:person/views/:view` → the `Reply` as JSON. `Refused` is a 200: an outcome the
 *   app decided, not a failed request. An `Opened` reply, carrying a copy's snapshot, is compressed
 *   when the request accepts it (brotli, else gzip); the other replies are too small to gain.
 * - `GET /people/:person/views/:view/pushes?stream=:id` → an event stream, one `push` event per
 *   `Push`, its data the push's JSON. A person who hasn't opened the view is answered 409: there is
 *   nothing yet to listen to.
 * - **A post's pushes** are written before it is answered (the server awaits its listeners), but on
 *   connections of their own, which a client may read later. So each reply says, in its
 *   `pushes-sent` header, how many pushes each stream (by the id its client named it) had been
 *   written once the post was done, for the client to wait for its own. Pushes written while a post
 *   waited its turn are counted too: a client then waits for some it would have got anyway.
 * - `GET /people/:person/me` → `Me` as JSON.
 * - An unknown person is a 404. A path not listed here goes to `next`, as every other error does.
 * - The person rides in the path, so the push stream needs no headers: an `EventSource` reads it too.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import { json } from 'node:stream/consumers';
import { promisify } from 'node:util';
import { brotliCompress, gzip } from 'node:zlib';
import { jsonText } from '../../appkit/renderer/json.ts';
import { NotOpened, type Server } from '../server/index.ts';
import { UnknownPerson } from '../server/installation.ts';
import type { PostBody, Reply } from '../wire.ts';

/** A Node request handler, as Connect (and so Vite's server) mounts one. */
export type RequestHandler = (
  request: IncomingMessage,
  response: ServerResponse,
  next: (error?: unknown) => void,
) => void;

/** The encodings an `Opened` reply is compressed in, preferred first. */
const encoders = [
  { name: 'br', encode: promisify(brotliCompress) },
  { name: 'gzip', encode: promisify(gzip) },
] as const;

/** How many pushes each stream had been written, by the id its client named it. */
type Sent = Map<string, number>;

interface Call {
  readonly request: IncomingMessage;
  readonly response: ServerResponse;
}

/** What every request of one handler reaches: the server, and what each running post counts. */
interface Serving {
  readonly server: Server;
  readonly counting: Set<Sent>;
}

// The statuses the API answers with.
const OK = 200;
const NOT_FOUND = 404;
const CONFLICT = 409;

/** The status each error a request can make is answered with. */
const errorStatus = (error: unknown): number | undefined => {
  if (error instanceof UnknownPerson) {
    return NOT_FOUND;
  }
  return error instanceof NotOpened ? CONFLICT : undefined;
};

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(jsonText(value));
}

/**
 * Answers `reply` with the pushes `sent` its post made, an `Opened` reply compressed in the first
 * encoding the request accepts.
 */
async function sendReply({ request, response }: Call, reply: Reply, sent: Sent) {
  const accepted = request.headers['accept-encoding'] ?? '';
  const encoder = encoders.find(({ name }) => accepted.includes(name));
  const headers = {
    'content-type': 'application/json',
    'pushes-sent': jsonText(Object.fromEntries(sent)),
  };
  if (reply._type !== 'Opened' || encoder === undefined) {
    response.writeHead(OK, headers);
    response.end(jsonText(reply));
    return;
  }
  const body = await encoder.encode(jsonText(reply));
  response.writeHead(OK, {
    ...headers,
    'content-encoding': encoder.name,
    vary: 'accept-encoding',
  });
  response.end(body);
}

/** Posts `body` to `view` for `person`, counting the pushes each stream is written meanwhile. */
async function postCounted(
  { server, counting }: Serving,
  person: string,
  view: string,
  call: Call,
) {
  const body = (await json(call.request)) as PostBody;
  const sent: Sent = new Map();
  counting.add(sent);
  try {
    const reply = await server.post(person, view, body);
    await sendReply(call, reply, sent);
  } finally {
    counting.delete(sent);
  }
}

/** Streams each push to `view` to the call's response, until its request closes. */
function streamPushes({ server, counting }: Serving, person: string, view: string, call: Call) {
  const stream = new URL(call.request.url ?? '/', 'http://localhost').searchParams.get('stream');
  let written = 0;
  const unlisten = server.listen(person, view, (push) => {
    const { promise, resolve } = Promise.withResolvers<void>();
    call.response.write(`event: push\ndata: ${jsonText(push)}\n\n`, () => resolve());
    written += 1;
    if (stream !== null) {
      for (const sent of counting) {
        sent.set(stream, written);
      }
    }
    return promise;
  });
  call.request.on('close', unlisten);
  call.response.writeHead(OK, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  });
  call.response.flushHeaders();
}

/** Answers the call if its path is one of the API's; whether it was. */
async function answered(serving: Serving, call: Call): Promise<boolean> {
  const { request, response } = call;
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  const [root, people, person, kind, view, pushes, ...rest] = pathname
    .split('/')
    .map(decodeURIComponent);
  if (root !== '' || people !== 'people' || person === undefined || rest.length > 0) {
    return false;
  }
  if (kind === 'me' && view === undefined && request.method === 'GET') {
    sendJson(response, OK, await serving.server.me(person));
    return true;
  }
  if (kind !== 'views' || view === undefined) {
    return false;
  }
  if (pushes === undefined && request.method === 'POST') {
    await postCounted(serving, person, view, call);
    return true;
  }
  if (pushes === 'pushes' && request.method === 'GET') {
    streamPushes(serving, person, view, call);
    return true;
  }
  return false;
}

/** `server` served over HTTP. */
export function httpHandler(server: Server): RequestHandler {
  const serving: Serving = { server, counting: new Set() };
  return (request, response, next) => {
    answered(serving, { request, response }).then(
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
