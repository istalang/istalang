/**
 * The host (host.ts) and its link (link/) on the skeleton app: deliveries that wait on another
 * instance, timers and watchers derived again after a restart, what the host's externs refuse, the
 * link's identity checks, and browsers adopting and dropping views.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import type { Build } from './build.ts';
import type { Envelope } from './link/link.ts';
import {
  type Browser,
  browserOf,
  MemoryStorage,
  pageRun,
  type Server,
  sara,
  serverOf,
  settle,
  skeletonBuild,
  type World,
  worldOf,
} from './skeleton.test-kit.ts';

let build: Build;
beforeAll(async () => {
  build = await skeletonBuild();
}, 60_000);

const omid = { person: { id: 'omid', name: 'Omid' }, lang: 'en' };
const pageOf = (person: string) => `page:counter:${person}`;
const viewOf = (person: string) => `${pageOf(person)}/1`;

/** A server with Sara's page started and her browser connected, her view opened. */
async function opened(world: World, server = serverOf(world)) {
  await server.host.start(pageOf('sara'), pageRun(build), [sara]);
  const browser = browserOf(world, server, 'sara');
  await settle(server.host, browser.host);
  browser.input(viewOf('sara'), 'opened');
  await settle(server.host, browser.host);
  return { server, browser };
}

/** The failure of the skeleton's page reaching its unbound platform extern. */
const UNBOUND = /^page:counter:sara: .*platformThing\(\) isn't bound on this side/u;

const shown = (browser: Browser) => browser.screen.at(-1)?.body;

describe('the host', () => {
  it('serves later deliveries while one waits on another instance', async () => {
    const world = worldOf(build);
    const { server, browser } = await opened(world);
    browser.input(viewOf('sara'), 'work');
    browser.input(viewOf('sara'), 'press');
    await settle(server.host, browser.host);
    expect(shown(browser)).toBe(1n);
    world.clock.set(1000n);
    await settle(server.host, browser.host);
    expect(shown(browser)).toBe(100n);
    expect(world.failures).toEqual([]);
  });

  it('arms timers and watchers again from its store after a restart', async () => {
    const world = worldOf(build);
    const { server, browser } = await opened(world);
    browser.input(viewOf('sara'), 'work');
    await settle(server.host, browser.host);
    browser.disconnect();
    const restarted = serverOf(world, server);
    const storage = new MemoryStorage();
    const reloaded = browserOf(world, restarted, 'sara', storage);
    await settle(restarted.host, reloaded.host);
    world.clock.set(1000n);
    await settle(restarted.host, reloaded.host);
    expect(shown(reloaded)).toBe(100n);
  });

  it('drops a message nothing takes', () => {
    const world = worldOf(build);
    const server = serverOf(world);
    server.host.send({ to: 'nobody', from: 'test', body: null });
    expect(world.failures).toEqual(['test: Nothing takes a message to nobody.']);
  });

  it("refuses a context running at a person, and retiring another's view", async () => {
    const world = worldOf(build);
    const { server, browser } = await opened(world);
    await server.host.start(pageOf('omid'), pageRun(build), [omid]);
    server.host.send({ to: pageOf('sara'), from: 'test', body: 'runAt' });
    server.host.send({ to: pageOf('sara'), from: 'test', body: { retire: viewOf('omid') } });
    await settle(server.host, browser.host);
    expect(world.failures).toEqual([
      `${pageOf('sara')}: Only a spawned instance runs at a person.`,
      `${pageOf('sara')}: Only its parent retires ${viewOf('omid')}.`,
    ]);
    expect(server.link.views('omid')).toHaveLength(1);
  });

  it("binds the platform's externs and refuses the rest", async () => {
    const world = worldOf(build);
    const { server, browser } = await opened(world);
    browser.input(viewOf('sara'), 'platform');
    await settle(server.host, browser.host);
    expect(world.failures).toEqual([expect.stringMatching(UNBOUND)]);

    const bound = worldOf(build);
    const served = await opened(bound, serverOf(bound, { externs: platformThing(7n) }));
    served.browser.input(viewOf('sara'), 'platform');
    await settle(served.server.host, served.browser.host);
    expect(shown(served.browser)).toBe(7n);
  });
});

/** The skeleton's platform extern, answering `value`. */
const platformThing = (value: bigint) => ({ '/pkg/app.platformThing()': () => value });

/** What reaches Sara's page, taken before her page does. */
function heardAtPage(server: Server): Envelope[] {
  const heard: Envelope[] = [];
  server.host.listen(pageOf('sara'), (envelope) => heard.push(envelope));
  return heard;
}

describe('the link', () => {
  it("stamps a browser's message with its session's person, whatever it says", async () => {
    const world = worldOf(build);
    const { server } = await opened(world);
    const heard = heardAtPage(server);
    server.link.received('sara', {
      kind: 'message',
      envelope: { to: pageOf('sara'), from: viewOf('sara'), by: 'omid', body: 'press' },
    });
    expect(heard).toEqual([
      { to: pageOf('sara'), from: viewOf('sara'), by: 'sara', body: 'press' },
    ]);
  });

  it("drops a message from another person's view, or to anything but its parent", async () => {
    const world = worldOf(build);
    const { server } = await opened(world);
    const heard = heardAtPage(server);
    const message = { to: pageOf('sara'), from: viewOf('sara'), body: 'press' };
    server.link.received('omid', { kind: 'message', envelope: message });
    server.link.received('sara', { kind: 'message', envelope: { ...message, to: 'elsewhere' } });
    expect(heard).toEqual([]);
    expect(world.failures).toEqual([
      'omid: A browser of omid sent what no view of theirs may send.',
      `${viewOf('sara')}: A view sends only to its parent, not elsewhere.`,
    ]);
  });

  it('has every browser of a person run the view, each told what its page sends', async () => {
    const world = worldOf(build);
    const { server, browser } = await opened(world);
    const second = browserOf(world, server, 'sara');
    browser.input(viewOf('sara'), 'press');
    await settle(server.host, browser.host, second.host);
    expect([shown(browser), shown(second)]).toEqual([1n, 1n]);
  });

  it('drops on connecting a view retired while the browser was away', async () => {
    const world = worldOf(build);
    const storage = new MemoryStorage();
    const server = serverOf(world);
    await server.host.start(pageOf('sara'), pageRun(build), [sara]);
    const away = browserOf(world, server, 'sara', storage);
    await settle(server.host, away.host);
    away.disconnect();
    server.host.send({ to: pageOf('sara'), from: viewOf('sara'), body: 'close' });
    await settle(server.host);
    const back = browserOf(world, server, 'sara', storage);
    await settle(server.host, back.host);
    expect([away.host.has(viewOf('sara')), back.link.views()]).toEqual([false, []]);
  });
});
