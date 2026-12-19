/**
 * The skeleton (messaging-design.md §10) on two hosts joined in memory: a page shows a counter,
 * which moves to Sara's browser, opens, counts, survives both sides restarting, and is retired.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import type { Build } from './build.ts';
import {
  browserOf,
  MemoryStorage,
  pageRun,
  sara,
  serverOf,
  settle,
  skeletonBuild,
  worldOf,
} from './skeleton.test-kit.ts';

let build: Build;
beforeAll(async () => {
  build = await skeletonBuild();
}, 60_000);

const page = 'page:counter:sara';
const view = `${page}/1`;

describe('the skeleton', () => {
  it('moves, opens, counts, resumes on both sides and retires', async () => {
    const world = worldOf(build);
    const server = serverOf(world);
    const storage = new MemoryStorage();
    const browser = browserOf(world, server, 'sara', { storage });

    await server.host.start(page, pageRun(build), [sara]);
    expect(server.link.views('sara').map(({ name, parent }) => ({ name, parent }))).toEqual([
      { name: view, parent: page },
    ]);
    await settle(server.host, browser.host);
    expect(browser.host.has(view)).toBe(true);

    browser.input(view, 'opened');
    browser.input(view, 'press');
    await settle(server.host, browser.host);
    expect(browser.screen.at(-1)?.body).toBe(1n);

    browser.disconnect();
    const restarted = serverOf(world, server);
    const reloaded = browserOf(world, restarted, 'sara', { storage });
    reloaded.input(view, 'press');
    await settle(restarted.host, reloaded.host);
    expect(reloaded.screen.at(-1)?.body).toBe(2n);

    reloaded.input(view, 'close');
    await settle(restarted.host, reloaded.host);
    expect(restarted.link.views('sara')).toEqual([]);
    expect(reloaded.host.has(view)).toBe(false);
    expect(world.failures).toEqual([]);
  });
});
