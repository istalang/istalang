/**
 * The link over HTTP (http.ts): the skeleton's counter moved, opened and pressed through a real
 * Node server, the person named by a header standing for the platform's session.
 */

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Build } from '../build.ts';
import { createHost } from '../host.ts';
import { localStorageStore } from '../local-storage-store.ts';
import {
  MemoryStorage,
  pageRun,
  sara,
  serverOf,
  settle,
  skeletonBuild,
  worldOf,
} from '../skeleton.test-kit.ts';
import { browserLink } from './browser.ts';
import { linkOverHttp, serveLink } from './http.ts';
import type { Envelope } from './link.ts';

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

    const failed = (instance: string, message: string) =>
      world.failures.push(`${instance}: ${message}`);
    const store = localStorageStore(new MemoryStorage(), build, 'sara');
    const link = browserLink({
      store,
      up: linkOverHttp({
        url,
        session: { headers: { 'x-person': 'sara' } },
        received: (frame) => link.received(frame),
        stopped: stop.signal,
        broke: (error) => failed('link', String(error)),
      }),
      deliver: (envelope) => browser.send(envelope),
      failed,
    });
    const browser = createHost({
      ...world,
      store,
      seed: new Uint8Array(32),
      externs: {},
      link,
      failed,
    });
    const screen: Envelope[] = [];
    browser.listen('screen', (envelope) => screen.push(envelope));

    await server.host.start('page:counter:sara', pageRun(build), [sara]);
    await expect.poll(() => browser.has('page:counter:sara/1')).toBe(true);
    browser.send({ to: 'page:counter:sara/1', from: 'screen', body: 'press' });
    await expect
      .poll(async () => {
        await settle(server.host, browser);
        return screen.at(-1)?.body;
      })
      .toBe(1n);
    expect(world.failures).toEqual([]);
  });
});
