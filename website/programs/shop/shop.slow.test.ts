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

beforeAll(() => build(shop, 'orders.ista', '1'), longTestTimeout);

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
  /** A parent that waits for two instances it spawned, one of which freezes. */
  const family = [
    "from '/std/time' import * as time",
    'extern fn say(text: String)',
    'ista async fn child(n: Int) -> Int:',
    '  await time.delay(50ms)',
    '  if n == 2: panic("two")',
    '  n * 10',
    'ista async fn parent():',
    '  const both = [spawn child(1), spawn child(2)]',
    '  for each in both:',
    '    match await each.result():',
    '      case Ok(n): say(n.toString())',
    '      case Err(error): say(error.message)',
    '  say("done")',
    '',
  ].join('\n');

  it('wakes an instance for its timer, and for the end of one it waits for', {
    timeout: longTestTimeout,
  }, async () => {
    const directory = temporary();
    cpSync(join(shop, 'package.ista'), join(directory, 'package.ista'));
    writeFileSync(join(directory, 'main.ista'), family);
    // Beside the shop's own builds, where a module finds `istalang`, and out of its server's sight.
    await build(directory, 'main.ista', 'test/family');
    const { default: program } = await module<{ default: LiveProgram }>('builds/test/family.mjs');
    const { Host } = await module<HostModule>('host.mjs');
    const said: unknown[] = [];
    const frozen: unknown[] = [];
    const failed: unknown[] = [];
    const store = memoryStore();
    const host = new Host({
      programs: [program],
      externs: {
        '/pkg/main.say(String)': (text: string) => {
          said.push(text);
        },
      },
      store,
      report: {
        logs: () => undefined,
        frozen: (name) => frozen.push(name),
        failed: (name) => failed.push(name),
      },
    });
    await host.begin('family', '/pkg/main.parent()');
    expect(said).toEqual([]);
    await vi.waitFor(() => expect(said).toEqual(['10', 'two', 'done']));
    expect(frozen).toEqual(['family/2']);
    expect(failed).toEqual([]);
  });
});

interface RemoteModule {
  readonly activateFrom: (
    rows: {
      readonly read: (name: string) => Promise<string | undefined>;
      readonly write: (changed: readonly (readonly [string, string])[]) => Promise<void>;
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
  it('goes on from what the one before it wrote', async () => {
    const { activateFrom } = await module<RemoteModule>('remote.mjs');
    const { default: orders } = await module<{ default: LiveProgram }>('builds/1.mjs');
    const saved = new Map<string, string>();
    const rows = {
      read: async (name: string) => saved.get(name),
      write: (changed: readonly (readonly [string, string])[]) => {
        for (const [name, text] of changed) {
          saved.set(name, text);
        }
        return Promise.resolve();
      },
    };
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
});
