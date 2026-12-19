/**
 * The executor (executor.ts, externs.ts, wakeups.ts) on the test app, a server and Sara's browser:
 * views moved, opened, pressed, resumed after restarts and retired; deliveries awaiting other
 * instances and jobs; one activation at a time; the host's externs' rules; a panicked instance's
 * effects dropped; the platform's externs bound on the server and refused in a browser.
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

const LIMIT = '/pkg/app.limit';
const SLOW_JOB = '/pkg/app.slowJob()';

const listed = (titles: readonly { readonly listing: unknown }[]) =>
  titles.map(({ listing }) => (listing as { readonly title: string }).title);

describe('the executor', () => {
  it('moves a view to its person, which counts, resumes after both sides restart, and retires', async () => {
    const world = worldOf(build);
    const server = serverOf(world);
    const storage = new MemoryStorage();
    await server.executor.start(APP, pageOf('sara'), PAGE_START, [viewerOf('sara')]);
    // The view's first segment ran in the page's activation: it is moved once `start` resolves.
    expect(server.viewsOf('sara').map(({ name, parent }) => [name, parent])).toEqual([
      [viewOf('sara'), pageOf('sara')],
    ]);
    const browser = browserOf(world, server, 'sara', storage);
    await settle(server.executor, browser.executor);
    browser.input(viewOf('sara'), 'press');
    await settle(server.executor, browser.executor);
    expect(browser.shown()).toBe(1n);

    browser.close();
    const restarted = serverOf(world, server);
    const reloaded = browserOf(world, restarted, 'sara', storage);
    reloaded.input(viewOf('sara'), 'press');
    await settle(restarted.executor, reloaded.executor);
    expect(reloaded.shown()).toBe(2n);

    reloaded.input(viewOf('sara'), 'close');
    await settle(restarted.executor, reloaded.executor);
    expect([restarted.viewsOf('sara'), reloaded.executor.has(viewOf('sara'))]).toEqual([[], false]);
    expect(world.failures).toEqual([]);
  });

  it('serves later messages while one awaits another instance', async () => {
    const world = worldOf(build);
    const { server, browser } = await saraOpened(world);
    browser.input(viewOf('sara'), 'work');
    browser.input(viewOf('sara'), 'press');
    await settle(server.executor, browser.executor);
    expect(browser.shown()).toBe(1n);
    world.clock.set(1000n);
    await settle(server.executor, browser.executor);
    expect(browser.shown()).toBe(100n);
  });

  it('arms timers and awaited ends again from its store after a restart', async () => {
    const world = worldOf(build);
    const { server, browser } = await saraOpened(world);
    browser.input(viewOf('sara'), 'work');
    await settle(server.executor, browser.executor);
    browser.close();
    const restarted = serverOf(world, server);
    const reloaded = browserOf(world, restarted, 'sara');
    await settle(restarted.executor, reloaded.executor);
    world.clock.set(1000n);
    await settle(restarted.executor, reloaded.executor);
    expect(reloaded.shown()).toBe(100n);
  });

  it('runs one activation at a time: a job the platform answers holds the next back', async () => {
    const world = worldOf(build);
    const job = Promise.withResolvers<bigint>();
    const server = serverOf(world, { externs: { [SLOW_JOB]: () => job.promise } });
    const { browser } = await saraOpened(world, server);
    browser.input(viewOf('sara'), 'slow');
    // The server waits on the job, so only the browser settles until it is answered.
    await settle(browser.executor);
    const omid = server.executor.start(APP, pageOf('omid'), PAGE_START, [viewerOf('omid')]);
    await settle(browser.executor);
    expect(server.viewsOf('omid')).toEqual([]);
    job.resolve(5n);
    await omid;
    await settle(server.executor, browser.executor);
    expect([server.viewsOf('omid').length, browser.shown()]).toEqual([1, 5n]);
  });

  it('forwards nowhere a message to an instance no side runs', () => {
    const world = worldOf(build);
    serverOf(world).executor.send({ to: 'nobody', from: 'test', body: null });
    expect(world.failures).toEqual(['test: Nothing takes a message to nobody.']);
  });
});

describe("the host's externs", () => {
  it('refuse a context running at a person', async () => {
    const world = worldOf(build);
    const { server } = await saraOpened(world);
    server.executor.send({ to: pageOf('sara'), from: 'test', body: 'runAt' });
    await settle(server.executor);
    expect(world.failures).toEqual([
      `${pageOf('sara')}: Error: Only a spawned instance runs at a person.`,
    ]);
  });

  it('refuse an instance running at a person twice, which then runs nowhere', async () => {
    const world = worldOf(build);
    const { server } = await saraOpened(world);
    server.executor.send({ to: pageOf('sara'), from: 'test', body: 'twice' });
    await settle(server.executor);
    expect(world.failures).toEqual([expect.stringContaining('runs at a person once')]);
    expect(listed([...server.viewsOf('sara'), ...server.viewsOf('omid')])).toEqual(['Counter']);
  });

  it("refuse retiring another's view, which stays", async () => {
    const world = worldOf(build);
    const { server } = await saraOpened(world);
    await server.executor.start(APP, pageOf('omid'), PAGE_START, [viewerOf('omid')]);
    server.executor.send({ to: pageOf('sara'), from: 'test', body: { retire: viewOf('omid') } });
    await settle(server.executor);
    expect(world.failures).toEqual([
      `${pageOf('sara')}: Error: Only its parent retires ${viewOf('omid')}.`,
    ]);
    expect(server.viewsOf('omid')).toHaveLength(1);
  });

  it('send nothing and move nothing of an instance that panicked', async () => {
    const world = worldOf(build);
    const { server, browser } = await saraOpened(world);
    browser.input(viewOf('sara'), 'panic');
    server.executor.send({ to: pageOf('sara'), from: 'test', body: 'broken' });
    await settle(server.executor, browser.executor);
    expect(browser.screen.map(({ body }) => body)).not.toContain('before');
    expect(listed(server.viewsOf('sara'))).toEqual(['Counter']);
  });
});

describe("the platform's externs", () => {
  it('are bound on the server and refused in a browser, where a view reads none', async () => {
    const bound = worldOf(build);
    const served = await saraOpened(bound, serverOf(bound, { externs: { [LIMIT]: () => 9n } }));
    served.browser.input(viewOf('sara'), 'platform');
    await settle(served.server.executor, served.browser.executor);
    expect([served.browser.shown(), bound.failures]).toEqual([9n, []]);

    served.browser.input(viewOf('sara'), 'limit');
    await settle(served.server.executor, served.browser.executor);
    expect(bound.failures).toEqual([expect.stringContaining(`${LIMIT} isn't bound on this side`)]);
  });
});
