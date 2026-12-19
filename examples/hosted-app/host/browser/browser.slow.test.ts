/**
 * A browser (browser.ts): the views it runs follow the server's list, a view it runs keeps its own
 * state across a reload, and one retired while it was away is forgotten when it connects again.
 */

import { describe, expect, it } from 'vitest';
import {
  APP,
  appBuild,
  browserOf,
  MemoryStorage,
  PAGE_START,
  pageOf,
  saraOpened,
  serverOf,
  settle,
  viewerOf,
  viewOf,
  worldOf,
} from '../host.test-kit.ts';

const build = appBuild('test-app');

describe('a browser', () => {
  it('keeps what its view showed across a reload, not the view as the server first had it', async () => {
    const world = worldOf(build());
    const storage = new MemoryStorage();
    const { server, browser } = await saraOpened(world);
    const first = browserOf(world, server, 'sara', { storage });
    await settle(server, browser, first);
    first.input(viewOf('sara'), 'press');
    await settle(server, browser, first);
    first.close();
    const reloaded = browserOf(world, server, 'sara', { storage });
    await settle(server, browser, reloaded);
    reloaded.input(viewOf('sara'), 'nothing');
    await settle(server, browser, reloaded);
    expect(reloaded.shown()).toBe(1n);
  });

  it('forgets on connecting a view retired while it was away', async () => {
    const world = worldOf(build());
    const storage = new MemoryStorage();
    const server = serverOf(world);
    await server.executor.start(APP, pageOf('sara'), PAGE_START, [viewerOf('sara')]);
    const away = browserOf(world, server, 'sara', { storage });
    await settle(server, away);
    away.close();
    server.executor.send({ to: pageOf('sara'), from: viewOf('sara'), body: 'close' });
    await settle(server);
    const back = browserOf(world, server, 'sara', { storage });
    await settle(server, back);
    expect([back.executor.has(viewOf('sara')), back.views.get()]).toEqual([false, []]);
  });

  it('wakes a view it takes in while the view awaits a timer', async () => {
    const world = worldOf(build());
    const { server, browser } = await saraOpened(world);
    server.executor.send({ to: pageOf('sara'), from: 'test', body: 'delayed' });
    await settle(server, browser);
    world.clock.set(1000n);
    await settle(server, browser);
    expect(browser.shown()).toBe('woke');
  });
});
