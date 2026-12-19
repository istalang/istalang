/**
 * The server (server.ts) at the boundary a browser crosses: what `POST /messages` takes, from whom
 * and to whom, `by` stamped from the session, bodies that aren't messages refused, and every browser
 * of a person told what its view's page sends.
 */

import { encodeJson } from 'istalang/json';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Build } from '../build/build.ts';
import {
  browserOf,
  pageOf,
  SESSION,
  type Server,
  saraOpened,
  settle,
  testAppBuild,
  viewOf,
  worldOf,
} from '../host.test-kit.ts';

let build: Build;
beforeAll(async () => {
  build = await testAppBuild();
}, 60_000);

/** Sara's server, with what reaches her page taken before her page does. */
async function sarasPage() {
  const world = worldOf(build);
  const { server } = await saraOpened(world);
  const heard: unknown[] = [];
  server.executor.listen(pageOf('sara'), (message) => heard.push(message));
  return { world, server, heard };
}

const post = (server: Server, body: string, person?: string) =>
  server.app.request('/messages', {
    method: 'POST',
    body,
    headers: person === undefined ? {} : { [SESSION]: person },
  });

const fromSarasView = (fields: Record<string, unknown> = {}) =>
  encodeJson({ to: pageOf('sara'), from: viewOf('sara'), body: 'press', ...fields });

describe("the server's POST /messages", () => {
  it("stamps a message with its session's person, whatever it says", async () => {
    const { server, heard } = await sarasPage();
    expect((await post(server, fromSarasView({ by: 'omid' }), 'sara')).status).toBe(204);
    expect(heard).toEqual([
      { to: pageOf('sara'), from: viewOf('sara'), by: 'sara', body: 'press' },
    ]);
  });

  it("refuses a message from another person's view, or to anything but its parent", async () => {
    const { world, server, heard } = await sarasPage();
    const answers = [
      (await post(server, fromSarasView(), 'omid')).status,
      (await post(server, fromSarasView({ to: 'elsewhere' }), 'sara')).status,
      (await post(server, fromSarasView({ from: 'constructor' }), 'sara')).status,
    ];
    expect([answers, heard, world.failures.length]).toEqual([[403, 403, 403], [], 3]);
  });

  it('refuses a request with no session, and a body that is no message', async () => {
    const { server, heard } = await sarasPage();
    const answers = [(await post(server, fromSarasView())).status];
    for (const body of [
      'not json',
      '',
      'null',
      '7',
      '{"to":"x"}',
      encodeJson({ from: 1, to: 'x' }),
    ]) {
      // biome-ignore lint/performance/noAwaitInLoops: each answer is read in turn.
      answers.push((await post(server, body, 'sara')).status);
    }
    expect([answers, heard]).toEqual([[401, 400, 400, 400, 400, 400, 400], []]);
  });

  it('takes an integer beyond 2^53 exactly, and long multi-byte text whole', async () => {
    const { server, heard } = await sarasPage();
    const text = '€'.repeat(100_000);
    await post(server, fromSarasView({ body: 9_007_199_254_740_993n }), 'sara');
    await post(server, fromSarasView({ body: text }), 'sara');
    expect(heard.map((message) => (message as { body: unknown }).body)).toEqual([
      9_007_199_254_740_993n,
      text,
    ]);
  });
});

describe("the server's GET /messages", () => {
  it('refuses a request with no session', async () => {
    const { server } = await sarasPage();
    expect((await server.app.request('/messages')).status).toBe(401);
  });

  it('tells every browser of a person what its view is sent', async () => {
    const world = worldOf(build);
    const { server, browser } = await saraOpened(world);
    const second = browserOf(world, server, 'sara');
    browser.input(viewOf('sara'), 'press');
    await settle(server.executor, browser.executor, second.executor);
    expect([browser.shown(), second.shown()]).toEqual([1n, 1n]);
  });
});
