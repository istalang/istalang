/**
 * What the host does with programs the skeleton doesn't write (host/fixtures/probe/app.ista): an
 * extern constant read where it isn't bound, an activation that sends and then panics, an instance
 * that runs at a person twice. Each is a rule of messaging-design.md (§12.7, §4's outbox, the
 * contract's `runAt`) the skeleton's tests leave unshown.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import type { Build } from './build.ts';
import {
  appBuild,
  browserOf,
  pageRun,
  sara,
  serverOf,
  settle,
  worldOf,
} from './skeleton.test-kit.ts';

let build: Build;
beforeAll(async () => {
  build = await appBuild('./fixtures/probe');
}, 60_000);

const page = 'page:probe:sara';
const view = `${page}/1`;
const LIMIT = '/pkg/app.limit';

describe('an extern constant of the app (messaging-design.md §12.7)', () => {
  it('is read by the page where the platform binds it, and not by a view in a browser that has none', async () => {
    const world = worldOf(build);
    const server = serverOf(world, { externs: { [LIMIT]: () => 9n } });
    await server.host.start(page, pageRun(build, 'probe'), [sara]);
    const browser = browserOf(world, server, 'sara');
    await settle(server.host, browser.host);

    browser.input(view, 'other');
    await settle(server.host, browser.host);
    expect(browser.screen.at(-1)?.body).toBe('other');
    expect(world.failures).toEqual([]);

    server.host.send({ to: page, from: view, body: 'constant' });
    await settle(server.host, browser.host);
    expect(browser.screen.at(-1)?.body).toBe(9n);
    expect(world.failures).toEqual([]);

    browser.input(view, 'constant');
    await settle(server.host, browser.host);
    expect(world.failures).toEqual([expect.stringContaining(`${LIMIT} isn't bound on this side`)]);
  });
});

describe('the outbox', () => {
  it('sends nothing of an activation that panicked', async () => {
    const world = worldOf(build);
    const server = serverOf(world);
    await server.host.start(page, pageRun(build, 'probe'), [sara]);
    const browser = browserOf(world, server, 'sara');
    await settle(server.host, browser.host);
    server.host.send({ to: page, from: view, body: 'panic' });
    await settle(server.host, browser.host);
    expect(world.failures).toEqual([expect.stringContaining('boom')]);
    expect(browser.screen.map(({ body }) => body)).not.toContain('before');
  });
});

describe('runAt', () => {
  it('moves nothing whose first segment panicked', async () => {
    const world = worldOf(build);
    const server = serverOf(world);
    const browser = browserOf(world, server, 'sara');
    await server.host.start(page, pageRun(build, 'probe'), [sara]);
    server.host.send({ to: page, from: 'test', body: 'broken' });
    await settle(server.host, browser.host);
    const broken = server.link
      .views('sara')
      .filter(({ listing }) => (listing as { title: string }).title === 'Broken');
    expect(broken).toEqual([]);
    expect(
      browser.link
        .views()
        .filter(({ listing }) => (listing as { title: string }).title === 'Broken'),
    ).toEqual([]);
  });

  it('panics a second call, and so moves the instance nowhere', async () => {
    const world = worldOf(build);
    const server = serverOf(world);
    const omid = browserOf(world, server, 'omid');
    const first = browserOf(world, server, 'sara');
    await server.host.start(page, pageRun(build, 'probe'), [sara]);
    server.host.send({ to: page, from: 'test', body: 'again' });
    await settle(server.host, omid.host, first.host);
    const twice = (person: string) =>
      server.link
        .views(person)
        .filter(({ listing }) => (listing as { title: string }).title === 'Twice');
    expect(world.failures).toEqual([expect.stringContaining('once')]);
    expect([twice('sara').length, twice('omid').length]).toEqual([0, 0]);
    expect(omid.link.views()).toEqual([]);
  });
});
