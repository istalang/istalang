/**
 * The host's tests' world: an app's build made once per test file (`appBuild`), a server and
 * people's browsers whose fetch calls the server's hono app in process, on a clock that stands still
 * until a test moves it. Restarting a side makes a new one over the same stores.
 */

import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Clock } from 'istalang/clock';
import { memoryStore } from 'istalang/store';
import { afterAll, beforeAll } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { type BrowserOptions, connectBrowser } from './browser/browser.ts';
import type { Build } from './build/build.ts';
import { buildApp, loadBuild } from './build/on-disk.ts';
import type { Executor } from './executor/executor.ts';
import type { HostExterns } from './executor/externs.ts';
import type { Message } from './executor/messages.ts';
import { createServer } from './server/server.ts';
import { type Wire, wireOf } from './wire.test-kit.ts';

/**
 * The app in `ista/<folder>`, built once for the test file calling this at its top level and removed
 * once its tests end; read it inside a test. Built into the package's gitignored `build/`, where a
 * page test's module loader finds it.
 */
export function appBuild(folder: string): () => Build {
  let built: Build | undefined;
  let out: string | undefined;
  beforeAll(async () => {
    const tests = join(import.meta.dirname, '../build/tests');
    mkdirSync(tests, { recursive: true });
    out = mkdtempSync(join(tests, `${folder}-`));
    await buildApp(join(import.meta.dirname, '../ista', folder), out);
    built = await loadBuild(out);
  }, longTestTimeout);
  afterAll(() => {
    if (out !== undefined) {
      rmSync(out, { recursive: true, force: true });
    }
  });
  return () => {
    if (built === undefined) {
      throw new Error(`${folder} is read before its build, outside a test.`);
    }
    return built;
  };
}

export const viewerOf = (person: string) => ({
  person: { id: person, name: person },
  lang: 'en',
});

export const pageOf = (person: string) => `page:counter:${person}`;
export const viewOf = (person: string) => `${pageOf(person)}/1`;

/** The test app, as the tests install it. */
export const APP = 'counter';

/** The start key of the test app's page. */
export const PAGE_START = '/pkg/app.counterPage(/lib/contract/people.Viewer)';

/** A `Storage` in memory, as a browser's `localStorage` is. */
export class MemoryStorage implements Storage {
  readonly #items = new Map<string, string>();
  get length() {
    return this.#items.size;
  }
  key = (index: number) => [...this.#items.keys()][index] ?? null;
  getItem = (key: string) => this.#items.get(key) ?? null;
  setItem = (key: string, value: string) => {
    this.#items.set(key, value);
  };
  removeItem = (key: string) => {
    this.#items.delete(key);
  };
  clear = () => this.#items.clear();
}

/**
 * A clock that stands still until a test moves it (`set`), settling every wait it passes: the
 * toolchain's `ManualClock` jumps to whatever is waited until, and a test needs a timer held.
 */
function heldClock() {
  let now = 0n;
  const waits = new Set<{ readonly at: bigint; readonly done: () => void }>();
  const set = (at: bigint) => {
    now = at;
    for (const wait of [...waits].filter((each) => each.at <= at)) {
      waits.delete(wait);
      wait.done();
    }
  };
  return {
    now: () => now,
    until: (at: bigint, cancelled?: AbortSignal) =>
      new Promise<void>((done) => {
        const wait = { at, done };
        waits.add(wait);
        cancelled?.addEventListener('abort', () => waits.delete(wait));
        set(now);
      }),
    set,
  } satisfies Clock & { readonly set: (at: bigint) => void };
}

export interface World {
  readonly builds: ReadonlyMap<string, Build>;
  readonly clock: ReturnType<typeof heldClock>;
  readonly seed: Uint8Array;
  readonly failures: string[];
  readonly failed: (instance: string, reason: string) => void;
  /** What crosses between the world's server and browsers. */
  readonly wire: Wire;
}

export function worldOf(build: Build): World {
  const failures: string[] = [];
  return {
    builds: new Map([[APP, build]]),
    clock: heldClock(),
    seed: new Uint8Array(32),
    failures,
    failed: (instance, reason) => failures.push(`${instance}: ${reason}`),
    wire: wireOf(),
  };
}

/** The header standing for a session in the tests: it names the person. */
export const SESSION = 'x-person';

/** A server binding the platform's `externs`. */
export function serverOf(world: World, externs: HostExterns = {}) {
  const server = createServer({
    ...world,
    store: memoryStore(),
    externs: () => externs,
    personOf: (request) => request.headers.get(SESSION) ?? undefined,
  });
  return { ...server, wire: world.wire };
}

export type Server = ReturnType<typeof serverOf>;

/** What a test browser is given beyond its person: its `localStorage`, and the page's externs. */
interface BrowserParts {
  readonly storage?: Storage;
  readonly externs?: HostExterns;
}

/** `person`'s browser over `storage`, binding the page's `externs`, its fetch calling `server`'s
 * app in process. */
export function browserOf(
  world: World,
  server: Server,
  person: string,
  { storage = new MemoryStorage(), externs = {} }: BrowserParts = {},
) {
  const options: BrowserOptions = {
    ...world,
    storage,
    externs,
    person,
    url: 'http://server/messages',
    session: { headers: { [SESSION]: person } },
    fetch: world.wire.fetching(
      world.wire.serving((input, init) => server.app.request(input, init)),
    ),
  };
  const browser = connectBrowser(options);
  const screen: Message[] = [];
  browser.executor.listen('screen', (message) => screen.push(message));
  return {
    ...browser,
    screen,
    /** What the view last sent the screen. */
    shown: () => screen.at(-1)?.body,
    /** Has the screen send `body` to `view`. */
    input: (view: string, body: unknown) =>
      browser.executor.send({ to: view, from: 'screen', body }),
  };
}

/**
 * Waits until nothing is left to run on `server` or `browsers`: each executor idle, and nothing on
 * its way between them (`server.wire`), still so once a turn of the event loop has let it cross.
 */
export async function settle(
  server: { readonly executor: Executor; readonly wire: Wire },
  ...browsers: readonly { readonly executor: Executor }[]
): Promise<void> {
  const executors = [server.executor, ...browsers.map(({ executor }) => executor)];
  do {
    // biome-ignore lint/performance/noAwaitInLoops: what crossed in a turn may have run something.
    await Promise.all(executors.map((executor) => executor.idle()));
    await new Promise((crossed) => setTimeout(crossed, 0));
  } while (server.wire.busy() || executors.some((executor) => executor.busy()));
}

/** A server with Sara's page started, her browser connected and her view opened. */
export async function saraOpened(world: World, server = serverOf(world)) {
  await server.executor.start(APP, pageOf('sara'), PAGE_START, [viewerOf('sara')]);
  const browser = browserOf(world, server, 'sara');
  await settle(server, browser);
  browser.input(viewOf('sara'), 'opened');
  await settle(server, browser);
  return { server, browser };
}
