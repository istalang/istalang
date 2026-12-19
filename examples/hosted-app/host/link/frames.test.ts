/**
 * The link's identity rules against frames a hostile browser can post (messaging-design.md §5, §10),
 * with no program built: the server's end over a memory store, then over a real HTTP server, and a
 * browser's store across builds.
 *
 * Whatever a frame says, the server's end takes a message only from a live view of the session's
 * person, only to its parent, and answers anything else by reporting it: never by throwing, which
 * would end a request handler (and with it the process) over one person's bad frame.
 */

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { memoryStore } from 'istalang/store';
import { afterEach, describe, expect, it } from 'vitest';
import type { Build } from '../build.ts';
import { localStorageStore } from '../local-storage-store.ts';
import { MemoryStorage } from '../skeleton.test-kit.ts';
import { serveLink } from './http.ts';
import type { Envelope } from './link.ts';
import { memoryRecords, serverLink } from './server.ts';

const page = 'page:counter:sara';
const view = `${page}/1`;

/** A store holding Sara's view, as the host's does once the view committed. */
function storeWithView() {
  const store = memoryStore();
  store.writeSnapshots(new Map([[view, 'snapshot']]));
  return store;
}

/** A server end with Sara's view moved to her, and what it handed the host and reported. */
function served() {
  const delivered: Envelope[] = [];
  const failures: string[] = [];
  const link = serverLink({
    records: memoryRecords(),
    store: storeWithView(),
    deliver: (envelope) => delivered.push(envelope),
    failed: (instance, why) => failures.push(`${instance}: ${why}`),
  });
  link.moving.moved({ name: view, parent: page, person: 'sara', listing: null });
  return { link, delivered, failures };
}

const message = (envelope: Partial<Envelope>): Envelope => ({
  to: page,
  from: view,
  body: 'press',
  ...envelope,
});

/** What no browser of ista's own would send up. */
const hostile: readonly [string, unknown][] = [
  ['null', null],
  ['a number', 7],
  ['a string', 'press'],
  ['an empty object', {}],
  ['a frame', { kind: 'message', envelope: message({}) }],
  ['a message from nobody', { to: page, body: 'press' }],
  ['a message from a number', { to: page, from: 1, body: null }],
  ['a message to nothing', { from: view, body: null }],
  ['a message from a name on the prototype', message({ from: 'constructor' })],
  ["a message to another than the view's parent", message({ to: 'elsewhere' })],
];

describe("the server's end given a hostile message", () => {
  it.each(hostile)('reports %s and delivers nothing', (_, sent) => {
    const { link, delivered, failures } = served();
    expect(() => link.received('sara', sent)).not.toThrow();
    expect(delivered).toEqual([]);
    expect(failures).toHaveLength(1);
  });

  it('takes the retired view of a person for nobody', () => {
    const { link, delivered, failures } = served();
    link.moving.retired(view);
    link.received('sara', message({}));
    expect(delivered).toEqual([]);
    expect(failures).toHaveLength(1);
  });

  it("stamps the session's person over a forged `by`", () => {
    const { link, delivered } = served();
    link.received('sara', message({ by: 'omid' }));
    expect(delivered).toEqual([{ to: page, from: view, by: 'sara', body: 'press' }]);
  });
});

describe('the link over HTTP given a hostile request', () => {
  const closing: (() => void)[] = [];
  afterEach(() => {
    for (const close of closing.splice(0)) {
      close();
    }
  });

  /** The link served for the person a header names, with the unhandled rejections it raised. */
  async function listening() {
    const { link, delivered, failures } = served();
    const serve = serveLink(
      link,
      '/link',
      (request) => request.headers['x-person'] as string | undefined,
    );
    const http = createServer((request, response) => {
      serve(request, response)
        .then((took) => took || response.writeHead(404).end())
        .catch(() => response.writeHead(500).end());
    });
    await new Promise<void>((done) => http.listen(0, done));
    closing.push(
      () => http.closeAllConnections(),
      () => http.close(),
    );
    return {
      url: `http://localhost:${(http.address() as AddressInfo).port}/link`,
      delivered,
      failures,
    };
  }

  const post = (url: string, body: string, person = 'sara') =>
    fetch(url, { method: 'POST', body, headers: { 'x-person': person } });

  it('answers no session 401 and takes nothing', async () => {
    const { url, delivered } = await listening();
    const response = await fetch(url, { method: 'POST', body: JSON.stringify(message({})) });
    expect(response.status).toBe(401);
    expect(delivered).toEqual([]);
  });

  it('answers a body that is not JSON or not a message without delivering', async () => {
    const { url, delivered } = await listening();
    for (const body of ['not json', '', '{"to":"x"}', 'null']) {
      // biome-ignore lint/performance/noAwaitInLoops: each request's outcome is read in turn.
      const response = await post(url, body);
      expect(response.status, body).toBeLessThan(500);
    }
    expect(delivered).toEqual([]);
  });

  it('delivers an integer beyond 2^53 exactly', async () => {
    const { url, delivered } = await listening();
    const big = 9_007_199_254_740_993n;
    await post(url, `{"to":"${page}","from":"${view}","body":${big}}`);
    expect(delivered.map(({ body }) => body)).toEqual([big]);
  });
});

describe('the link over HTTP given a large body', () => {
  it('delivers multi-byte text intact however the request is chunked', async () => {
    const delivered: Envelope[] = [];
    const link = serverLink({
      records: memoryRecords(),
      store: storeWithView(),
      deliver: (envelope) => delivered.push(envelope),
      failed: () => undefined,
    });
    link.moving.moved({ name: view, parent: page, person: 'sara', listing: null });
    const serve = serveLink(link, '/link', () => 'sara');
    const http = createServer((request, response) => {
      serve(request, response).catch(() => response.writeHead(500).end());
    });
    await new Promise<void>((done) => http.listen(0, done));
    try {
      const text = '€'.repeat(100_000);
      await fetch(`http://localhost:${(http.address() as AddressInfo).port}/link`, {
        method: 'POST',
        body: JSON.stringify(message({ body: text })),
      });
      expect(delivered.map(({ body }) => body)).toEqual([text]);
    } finally {
      http.closeAllConnections();
      http.close();
    }
  });
});

describe("a browser's store", () => {
  /** A build that is only a hash, which is all the store reads of it. */
  const built = (hash: string) => ({ program: { compiled: { hash } } }) as unknown as Build;

  it('reads no snapshot of another build, and none of another person', () => {
    const storage = new MemoryStorage();
    localStorageStore(storage, built('one'), 'sara').writeSnapshots(new Map([[view, 'snapshot']]));
    expect(localStorageStore(storage, built('one'), 'sara').readSnapshot(view)).toBe('snapshot');
    expect(localStorageStore(storage, built('two'), 'sara').readSnapshot(view)).toBeUndefined();
    expect(localStorageStore(storage, built('two'), 'sara').instances()).toEqual([]);
    expect(localStorageStore(storage, built('one'), 'omid').instances()).toEqual([]);
  });
});
