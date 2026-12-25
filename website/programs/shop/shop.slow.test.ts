/**
 * The shop does what the hosting pages say of it: its server takes an order through a freeze and a
 * restart, tells an ended order from a frozen one, and starts beside an order none of its builds
 * can go on with; and one activation runs over rows read and written around it. What its host does
 * between requests is the package's (src/hosting/host.test.ts).
 */

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import type { LiveProgram } from 'ista/live';
import { beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { build, built, type HostExterns, module, shop } from './shop.test-kit.ts';

/** A directory of the test's own. */
function temporary(): string {
  const directory = mkdtempSync(join(tmpdir(), 'istalang-shop-'));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

/** Instances waiting for instances they spawned, while timers and jobs run. */
const family = `
from '/std/runtime' import * as runtime
from '/std/time' import * as time

extern fn say(text: String)
extern live async fn slow()

ista async fn steps() -> Int:
  await time.delay(20ms)
  say("step 1")
  await time.delay(20ms)
  say("step 2")
  2

# Its child moves on while its own job runs.
ista async fn watcher():
  const stepping = spawn steps()
  const ending = stepping.result()
  await time.delay(10ms)
  await runtime.delegate slow()
  _ = await ending
  say("watched")

# It starts to wait for its child in the activation the child ends beside.
ista async fn late():
  const stepping = spawn steps()
  await time.delay(10ms)
  const ending = stepping.result()
  await runtime.delegate slow()
  _ = await ending
  say("late")
`;

const programs = { orders: 'builds/1.mjs', family: 'builds/test/family.mjs' };

beforeAll(() => {
  const directory = mkdtempSync(join(tmpdir(), 'istalang-family-'));
  cpSync(join(shop, 'package.ista'), join(directory, 'package.ista'));
  writeFileSync(join(directory, 'main.ista'), family);
  // Beside the shop's own builds, where a module finds `ista`, and out of its server's sight.
  build(shop, 'orders.ista', join(shop, programs.orders));
  build(directory, 'main.ista', join(shop, programs.family));
  rmSync(directory, { recursive: true });
}, longTestTimeout);

/**
 * A copy of the shop with no build yet, under the shop's builds, where its modules find `ista` and
 * the shop's own server sees none of it.
 */
function shopCopy(): string {
  mkdirSync(join(shop, 'builds/test'), { recursive: true });
  const copy = mkdtempSync(join(shop, 'builds/test/shop-'));
  onTestFinished(() => rmSync(copy, { recursive: true, force: true }));
  for (const file of ['server.mjs', 'shop.mjs', 'store.mjs', 'package.ista', 'orders.ista']) {
    cpSync(join(shop, file), join(copy, file));
  }
  return copy;
}

/** The externs of the family, its job done after `milliseconds`, and what it said. */
function familyHost(milliseconds: number) {
  const said: string[] = [];
  const externs: HostExterns = {
    '/pkg/main.say(String)': (text: string) => {
      said.push(text);
    },
    '/pkg/main.slow()': () => delay(milliseconds),
  };
  return { said, externs };
}

const listening = /Listening on (?<address>\S+)/u;

/** The server of the shop at `folder` on the database `file`: what asks it, and what stops it. */
async function served(file: string, folder = shop) {
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: folder,
    // biome-ignore lint/style/useNamingConvention: environment variables.
    env: { DATABASE: file, PORT: '0' },
  });
  onTestFinished(() => {
    child.kill();
  });
  let said = '';
  child.stderr.on('data', (chunk) => {
    said += String(chunk);
  });
  const address = await vi.waitFor(() => {
    const found = listening.exec(said)?.groups?.address;
    if (found === undefined) {
      throw new Error(`The server isn't listening: ${said}`);
    }
    return found;
  }, longTestTimeout);
  return {
    /** What it wrote to its error stream so far. */
    said: () => said,
    get: async (path: string): Promise<unknown> => (await fetch(`${address}/${path}`)).json(),
    post: async (path: string, body?: object) => {
      const response = await fetch(`${address}/${path}`, {
        method: 'POST',
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, text: await response.text() };
    },
    stop: async () => {
      child.kill();
      await once(child, 'exit');
    },
  };
}

describe('the shop’s server', () => {
  it('takes an order through a freeze and a restart', { timeout: longTestTimeout }, async () => {
    const file = join(temporary(), 'shop.db');
    const first = await served(file);
    const placed = { id: '7', item: 'lamp', total: 40 };
    await first.post('orders', placed);
    await first.post('orders', placed);
    await first.post('payments', { order: '7', id: 'p1', euros: 10 });
    await first.post('payments', { order: '7', id: 'p1', euros: 10 });
    await expect(first.get('orders/7')).resolves.toMatchObject({ status: 'waiting for payment' });
    await first.post('payments', { order: '7', id: 'p2', euros: 30 });
    await expect(first.get('frozen')).resolves.toMatchObject([
      { name: 'order-7', state: { message: 'No shelf holds a lamp.' } },
    ]);
    const refused = await first.post('payments', { order: '7', id: 'p3', euros: 5 });
    expect(refused).toEqual({ status: 500, text: 'Order 7 is frozen. Send this again later.\n' });
    await first.stop();

    const second = await served(file);
    await second.post('shelves', { item: 'lamp', shelf: 'B4' });
    await second.post('retry/7');
    await expect(second.get('orders/7')).resolves.toMatchObject({ status: 'shipped as B4-7' });
    await expect(second.get('outbox')).resolves.toHaveLength(1);
    await expect(second.get('versions')).resolves.toEqual({});
  });

  it('says of an ended order that it has ended', { timeout: longTestTimeout }, async () => {
    const server = await served(join(temporary(), 'shop.db'));
    await server.post('orders', { id: '10', item: 'kite', total: 5 });
    await server.post('payments', { order: '10', id: 'p1', euros: 5 });
    await server.post('end/10');
    const late = await server.post('payments', { order: '10', id: 'p2', euros: 1 });
    expect(late).toEqual({ status: 500, text: 'Order 10 has ended.\n' });
  });

  it('starts beside an order no build of its can go on with, and lists it', {
    timeout: longTestTimeout,
  }, async () => {
    const copy = shopCopy();
    const file = join(temporary(), 'shop.db');
    build(copy, 'orders.ista', join(copy, 'builds/1.mjs'));
    const first = await served(file, copy);
    await first.post('orders', { id: '11', item: 'lamp', total: 40 });
    const older = Object.keys((await first.get('versions')) as object);
    await first.stop();

    const orders = readFileSync(join(copy, 'orders.ista'), 'utf8');
    writeFileSync(join(copy, 'orders.ista'), orders.replace('waiting for', 'awaiting'));
    build(copy, 'orders.ista', join(copy, 'builds/2.mjs'));
    rmSync(join(copy, 'builds/1.mjs'));
    const second = await served(file, copy);
    expect(second.said()).toContain("order-11 can't go on");
    await expect(second.get('frozen')).resolves.toMatchObject([
      { name: 'order-11', refused: expect.stringContaining('/pkg/orders.place') },
    ]);
    await expect(second.get('versions')).resolves.toEqual({ [older[0] ?? '']: 1 });
    await second.post('orders', { id: '12', item: 'lamp', total: 40 });
    await expect(second.get('orders/12')).resolves.toMatchObject({ status: 'awaiting payment' });
  });
});

interface SavedRow {
  readonly name: string;
  readonly saved: string;
  readonly wake: bigint | undefined;
}

interface RemoteModule {
  readonly activateFrom: (
    rows: {
      readonly read: (name: string) => Promise<string | undefined>;
      readonly write: (changed: readonly SavedRow[]) => Promise<void>;
    },
    name: string,
    options: {
      readonly programs: readonly LiveProgram[];
      readonly externs: HostExterns;
      readonly call?: object;
    },
  ) => Promise<{ readonly answers: readonly unknown[] }>;
}

describe('one activation over rows', () => {
  /** A table of saved instances, and when each is to be woken. */
  const table = () => {
    const saved = new Map<string, SavedRow>();
    const rows = {
      read: (name: string) => Promise.resolve(saved.get(name)?.saved),
      write: (changed: readonly SavedRow[]) => {
        for (const row of changed) {
          saved.set(row.name, row);
        }
        return Promise.resolve();
      },
    };
    return { saved, rows };
  };

  it('goes on from what the one before it wrote', async () => {
    const { activateFrom } = await module<RemoteModule>('remote.mjs');
    const orders = await built(programs.orders);
    const { rows } = table();
    const statuses: string[] = [];
    const externs: HostExterns = {
      '/pkg/orders.setStatus(String, String)': (_: string, status: string) => {
        statuses.push(status);
      },
      '/pkg/orders.sendInvoice(/pkg/orders.Order)': () => undefined,
      '/pkg/orders.shelfOf(String)': () => 'B4',
      '/pkg/orders.ship(String, String)': async (id: string) => `parcel-${id}`,
    };
    const called = (id: string, start: string, given: readonly unknown[], create: boolean) =>
      activateFrom(rows, 'order-7', {
        programs: [orders],
        externs,
        call: { id, start: `/pkg/orders.${start}`, arguments: given, create },
      });
    const placed = { id: '7', item: 'lamp', total: 40 };
    await called('a', 'place(/pkg/orders.Order)', [placed], true);
    await called('b', 'paid(String, Int)', ['p1', 40], false);
    expect(statuses).toEqual(['waiting for payment', 'shipped as parcel-7']);
  });

  it('writes only what it changed, and says when to look at each again', async () => {
    const { activateFrom } = await module<RemoteModule>('remote.mjs');
    const { saved, rows } = table();
    const { said, externs } = familyHost(200);
    const options = { programs: [await built(programs.family)], externs };
    const call = { id: 'a', start: '/pkg/main.watcher()', arguments: [], create: true };
    await activateFrom(rows, 'w', { ...options, call });
    expect(new Set(saved.keys())).toEqual(new Set(['w', 'w/1']));
    expect(saved.get('w/1')?.wake).toBeTypeOf('bigint');
    await delay(30);
    const parent = activateFrom(rows, 'w', options); // runs its job
    await delay(20);
    await activateFrom(rows, 'w/1', options); // the child's first step, meanwhile
    await parent;
    expect(saved.get('w')?.wake).toBeTypeOf('bigint');
    await delay(30);
    await activateFrom(rows, 'w/1', options);
    await activateFrom(rows, 'w', options);
    expect(said).toEqual(['step 1', 'step 2', 'watched']);
  });

  it('loads an instance its code asks about for the first time', async () => {
    const { activateFrom } = await module<RemoteModule>('remote.mjs');
    const { saved, rows } = table();
    const { said, externs } = familyHost(0);
    const options = { programs: [await built(programs.family)], externs };
    const call = { id: 'a', start: '/pkg/main.late()', arguments: [], create: true };
    await activateFrom(rows, 'l', { ...options, call });
    await delay(30);
    await activateFrom(rows, 'l', options); // asks for its child's result
    expect(saved.get('l')?.wake).toBeTypeOf('bigint');
    await activateFrom(rows, 'l/1', options);
    await delay(30);
    await activateFrom(rows, 'l/1', options);
    await activateFrom(rows, 'l', options);
    expect(said).toEqual(['step 1', 'step 2', 'late']);
  });

  it('refuses an instance the table lacks', async () => {
    const { activateFrom } = await module<RemoteModule>('remote.mjs');
    const { externs } = familyHost(0);
    const options = { programs: [await built(programs.family)], externs };
    await expect(activateFrom(table().rows, 'none', options)).rejects.toMatchObject({
      reason: 'unknownInstance',
    });
  });
});
