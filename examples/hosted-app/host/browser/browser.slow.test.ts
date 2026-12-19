/**
 * A browser (browser.ts): the views it runs follow the server's list, a view it runs keeps its own
 * state across a reload, and one retired while it was away is forgotten when it connects again.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import type { Build } from '../build/build.ts';
import {
  APP,
  browserOf,
  MemoryStorage,
  PAGE_START,
  pageOf,
  saraOpened,
  serverOf,
  settle,
  testAppBuild,
  viewerOf,
  viewOf,
  worldOf,
} from '../host.test-kit.ts';

let build: Build;
beforeAll(async () => {
  build = await testAppBuild();
}, 60_000);

describe('a browser', () => {
  it('keeps what its view showed across a reload, not the view as the server first had it', async () => {
    const world = worldOf(build);
    const storage = new MemoryStorage();
    const { server, browser } = await saraOpened(world);
    const first = browserOf(world, server, 'sara', storage);
    await settle(server.executor, first.executor);
    first.input(viewOf('sara'), 'press');
    await settle(server.executor, browser.executor, first.executor);
    first.close();
    const reloaded = browserOf(world, server, 'sara', storage);
    await settle(server.executor, reloaded.executor);
    reloaded.input(viewOf('sara'), 'nothing');
    await settle(server.executor, reloaded.executor);
    expect(reloaded.shown()).toBe(1n);
  });

  it('forgets on connecting a view retired while it was away', async () => {
    const world = worldOf(build);
    const storage = new MemoryStorage();
    const server = serverOf(world);
    await server.executor.start(APP, pageOf('sara'), PAGE_START, [viewerOf('sara')]);
    const away = browserOf(world, server, 'sara', storage);
    await settle(server.executor, away.executor);
    away.close();
    server.executor.send({ to: pageOf('sara'), from: viewOf('sara'), body: 'close' });
    await settle(server.executor);
    const back = browserOf(world, server, 'sara', storage);
    await settle(server.executor, back.executor);
    expect([back.executor.has(viewOf('sara')), back.views()]).toEqual([false, []]);
  });
});
