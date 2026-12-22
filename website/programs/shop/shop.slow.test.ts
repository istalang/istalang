/**
 * The shop does what the hosting pages say of it: its server takes an order through a freeze and a
 * restart, its host wakes what waits for a timer or for another instance, and one activation runs
 * over rows read and written around it.
 */

import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { LiveProgram, LiveStart } from 'istalang/live';
import { type InstanceStore, memoryStore } from 'istalang/store';
import { beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';

const shop = import.meta.dirname;
const ista = fileURLToPath(new URL('../../../dist/cli/main.js', import.meta.url));

type HostExterns = NonNullable<LiveStart['externs']>;

/** A module of the shop's, which is JavaScript a reader copies, as what these tests ask of it. */
const module = <Exports>(name: string): Promise<Exports> => import(join(shop, name));

/** Builds the program at `entry` of the package at `cwd` to the shop's `builds/<name>.mjs`. */
async function build(cwd: string, entry: string, name: string): Promise<void> {
  const out = join(shop, 'builds', `${name}.mjs`);
  mkdirSync(dirname(out), { recursive: true });
  await promisify(execFile)(process.execPath, [ista, 'build', entry, '--out', out], { cwd });
}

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

ista async fn child(n: Int) -> Int:
  await time.delay(50ms)
  if n == 2: panic("two")
  n * 10

ista async fn parent():
  const both = [spawn child(1), spawn child(2)]
  for each in both:
    match await each.result():
      case Ok(n): say(n.toString())
      case Err(error): say(error.message)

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

beforeAll(async () => {
  const directory = mkdtempSync(join(tmpdir(), 'istalang-family-'));
  cpSync(join(shop, 'package.ista'), join(directory, 'package.ista'));
  writeFileSync(join(directory, 'main.ista'), family);
  // Beside the shop's own builds, where a module finds `istalang`, and out of its server's sight.
  await Promise.all([
    build(shop, 'orders.ista', '1'),
    build(directory, 'main.ista', 'test/family'),
  ]);
  rmSync(directory, { recursive: true });
}, longTestTimeout);

/** The program built at `path`. */
const built = async (path: string): Promise<LiveProgram> =>
  (await module<{ default: LiveProgram }>(path)).default;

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

/** The shop's server on the database `file`: what asks it, and what stops it. */
async function served(file: string) {
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: shop,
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
    const placed = { id: '7', item: 'lamp', euros: 40 };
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
    expect(refused.status).toBe(500);
    await first.stop();

    const second = await served(file);
    await second.post('shelves', { item: 'lamp', shelf: 'B4' });
    await second.post('retry/7');
    await expect(second.get('orders/7')).resolves.toMatchObject({ status: 'shipped as B4-7' });
    await expect(second.get('outbox')).resolves.toHaveLength(1);
    await expect(second.get('versions')).resolves.toEqual({});
  });
});

/** The host's methods these tests call. */
interface Host {
  readonly begin: (name: string, start: string, given?: readonly unknown[]) => Promise<void>;
  readonly call: (name: string, start: string, given?: readonly unknown[]) => Promise<unknown>;
  readonly resume: () => void;
}

interface HostModule {
  // biome-ignore lint/style/useNamingConvention: a class.
  readonly Host: new (options: {
    readonly programs: readonly object[];
    readonly externs: HostExterns;
    readonly store: InstanceStore;
    readonly report: Record<'logs' | 'frozen' | 'failed', (...said: unknown[]) => void>;
  }) => Host;
}

describe('the shop’s host', () => {
  const familyRun = async (milliseconds: number) => {
    const { Host } = await module<HostModule>('host.mjs');
    const { said, externs } = familyHost(milliseconds);
    const frozen: unknown[] = [];
    const host = new Host({
      programs: [await built(programs.family)],
      externs,
      store: memoryStore(),
      report: {
        logs: () => undefined,
        frozen: (name) => frozen.push(name),
        failed: (_, error) => {
          throw error;
        },
      },
    });
    return { host, said, frozen };
  };

  it('wakes an instance for its timer, and for the end of one it waits for', async () => {
    const { host, said, frozen } = await familyRun(0);
    await host.begin('family', '/pkg/main.parent()');
    expect(said).toEqual([]);
    await vi.waitFor(() => expect(said).toEqual(['10', 'two']));
    expect(frozen).toEqual(['family/2']);
  });

  it('wakes an instance for an end that came while its job ran', async () => {
    const { host, said } = await familyRun(300);
    await host.begin('late', '/pkg/main.late()');
    await vi.waitFor(() => expect(said).toEqual(['step 1', 'step 2', 'late']), 5000);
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
    const placed = { id: '7', item: 'lamp', euros: 40 };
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
