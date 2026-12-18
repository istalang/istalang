/**
 * A server served over HTTP on a free local port, as the hosting serves it, and a client of it: what
 * a test of the HTTP ends runs the server through.
 */

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Server } from '../server/index.ts';
import type { Transport } from '../wire.ts';
import { httpTransport } from './client.ts';
import { httpHandler } from './server.ts';

export interface Served {
  /** The server's API URL. */
  readonly base: string;
  readonly transport: Transport;
  /** Stops serving, every push stream ended. */
  readonly close: () => Promise<void>;
}

/**
 * `server` served over HTTP, a path the API lacks answered 404 as the hosting would; each push
 * stream's request taken up `holdPushes` milliseconds late, as a slow connection would.
 */
export async function served(server: Server, holdPushes = 0): Promise<Served> {
  const handle = httpHandler(server);
  const http = createServer((request, response) => {
    const answer = () =>
      handle(request, response, (error) => {
        response.statusCode = error === undefined ? 404 : 500;
        response.end();
      });
    if (request.url?.includes('/pushes') === true) {
      setTimeout(answer, holdPushes);
    } else {
      answer();
    }
  });
  const { promise: listening, resolve } = Promise.withResolvers<void>();
  http.listen(0, '127.0.0.1', resolve);
  await listening;
  const { port } = http.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;
  return {
    base,
    transport: httpTransport(base),
    close: () => {
      const { promise: closed, resolve: done } = Promise.withResolvers<void>();
      http.close(() => done());
      http.closeAllConnections();
      return closed;
    },
  };
}
