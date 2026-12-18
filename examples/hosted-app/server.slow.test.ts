/**
 * The backend as the hosting mounts it (server.ts `startBackend`): over the build `hosted-app:prepare`
 * writes, on the wall clock, a request answered before the build loads waiting for it, and a path
 * the API lacks left to the hosting's next handler.
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../test/timeouts.ts';
import { httpTransport } from './host/http/client.ts';
import { buildFolder } from './host/server/build-folder.ts';
import { pageView } from './host/server/core.ts';
import { sara } from './host/server/leave.test-kit.ts';
import { startBackend } from './server.ts';

const OK = 200;
const NOT_FOUND = 404;
let http: Server;
let base: string;

beforeAll(async () => {
  if (!existsSync(join(buildFolder, 'wiring.json'))) {
    const run = spawnSync('npm', ['run', 'hosted-app:prepare'], { stdio: 'inherit' });
    if (run.status !== 0) {
      throw new Error(`hosted-app:prepare ended ${run.status}`);
    }
  }
  const backend = startBackend();
  http = createServer((request, response) =>
    backend(request, response, (error) => {
      response.statusCode = error === undefined ? NOT_FOUND : 500;
      response.end();
    }),
  );
  const { promise: listening, resolve } = Promise.withResolvers<void>();
  http.listen(0, '127.0.0.1', resolve);
  await listening;
  base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
}, longTestTimeout);

afterAll(() => {
  http.closeAllConnections();
  http.close();
});

describe('the hosted app backend', () => {
  it('lists a person the pages their roles admit, and 404s an unknown one', async () => {
    const me = await httpTransport(base).me(sara);
    expect(me.pages.map(({ name }) => name)).toEqual(['leave']);
    expect((await fetch(`${base}/people/nobody/me`)).status).toBe(NOT_FOUND);
  });

  it("answers a page not the person's with a 200 Refused", async () => {
    const response = await fetch(`${base}/people/${sara}/views/${pageView('team', sara)}`, {
      method: 'POST',
      body: JSON.stringify({ open: true }),
    });
    expect([response.status, await response.json()]).toEqual([
      OK,
      { _type: 'Refused', why: 'not yours to open' },
    ]);
  });

  it('leaves a path outside its API to the next handler', async () => {
    expect((await fetch(`${base}/elsewhere`)).status).toBe(NOT_FOUND);
  });
});
