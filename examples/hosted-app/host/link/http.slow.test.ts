/**
 * The link over HTTP (http.ts): the skeleton's counter moved, opened and pressed through a real
 * Node server, the person named by a header standing for the platform's session.
 */

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Build } from '../build.ts';
import {
  browserOf,
  pageRun,
  sara,
  serverOf,
  settle,
  skeletonBuild,
  worldOf,
} from '../skeleton.test-kit.ts';
import { linkOverHttp, serveLink } from './http.ts';

const NOT_FOUND = 404;

let build: Build;
beforeAll(async () => {
  build = await skeletonBuild();
}, 60_000);

const stop = new AbortController();
const closing: (() => void)[] = [];
afterEach(() => {
  stop.abort();
  for (const close of closing) {
    close();
  }
});

describe('the link over HTTP', () => {
  it('moves a view to the browser and carries its messages both ways', async () => {
    const world = worldOf(build);
    const server = serverOf(world);
    const served = serveLink(
      server.link,
      '/link',
      (request) => request.headers['x-person'] as string | undefined,
    );
    const http = createServer((request, response) => {
      served(request, response).then((took) => took || response.writeHead(NOT_FOUND).end());
    });
    await new Promise<void>((listening) => http.listen(0, listening));
    closing.push(
      () => http.closeAllConnections(),
      () => http.close(),
    );
    const url = `http://localhost:${(http.address() as AddressInfo).port}/link`;

    const browser = browserOf(world, server, 'sara', {
      transport: (received) => ({
        up: linkOverHttp({
          url,
          session: { headers: { 'x-person': 'sara' } },
          received,
          stopped: stop.signal,
          broke: (error) => world.failed('link', String(error)),
        }),
        disconnect: () => stop.abort(),
      }),
    });

    await server.host.start('page:counter:sara', pageRun(build), [sara]);
    await expect.poll(() => browser.host.has('page:counter:sara/1')).toBe(true);
    browser.input('page:counter:sara/1', 'press');
    await expect
      .poll(async () => {
        await settle(server.host, browser.host);
        return browser.screen.at(-1)?.body;
      })
      .toBe(1n);
    expect(world.failures).toEqual([]);
  });
});
