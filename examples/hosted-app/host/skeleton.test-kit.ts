/**
 * The host's tests' world: the skeleton app (ista/skeleton/app.ista) built once per test file, a
 * server host and people's browsers joined in memory, each frame crossing on a later microtask as
 * over a network, on a manual clock. Restarting either side makes a new host over the same store.
 */

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Clock } from 'istalang/clock';
import { type InstanceStore, memoryStore } from 'istalang/store';
import type { Build } from './build.ts';
import type { HostExterns } from './externs.ts';
import { createHost, type Host } from './host.ts';
import { type BrowserLink, browserLink } from './link/browser.ts';
import type { Envelope, Frame } from './link/link.ts';
import { memoryRecords, type Records, type ServerLink, serverLink } from './link/server.ts';
import { localStorageStore } from './local-storage-store.ts';
import { buildApp, loadBuild } from './node.ts';

/** Builds the skeleton app, as a test file does once. */
export function skeletonBuild(): Promise<Build> {
  const out = mkdtempSync(join(tmpdir(), 'hosted-app-skeleton-'));
  buildApp(join(import.meta.dirname, '../ista/skeleton'), out);
  return loadBuild(out);
}

/** The start key of the skeleton's page. */
export const pageRun = (build: Build): string =>
  (build.app as { readonly pages: { readonly counter: { readonly run: string } } }).pages.counter
    .run;

export const sara = { person: { id: 'sara', name: 'Sara' }, lang: 'en' };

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
 * Lets frames cross and hosts run, round after round: a round runs what every host has queued, then
 * the frames that made cross. Ten rounds outlast the longest chain a test makes (a press: browser,
 * server, browser, about four).
 */
export async function settle(...hosts: readonly Host[]): Promise<void> {
  for (let round = 0; round < 10; round += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: each round lets the last one's frames cross.
    await Promise.all(hosts.map((host) => host.idle()));
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** A clock that stands still until a test moves it (`set`), settling every wait it passes. */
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
  readonly build: Build;
  readonly clock: ReturnType<typeof heldClock>;
  readonly failures: string[];
}

export function worldOf(build: Build): World {
  return { build, clock: heldClock(), failures: [] };
}

const seed = new Uint8Array(32);

export interface Server {
  readonly host: Host;
  readonly link: ServerLink;
  readonly store: InstanceStore;
  readonly records: Records;
}

/** A server host over `store` and `records`, as after a restart when they are an earlier one's. */
export function serverOf(
  world: World,
  { store = memoryStore(), records = memoryRecords(), externs = {} as HostExterns } = {},
): Server {
  const failed = (instance: string, message: string) =>
    world.failures.push(`${instance}: ${message}`);
  const link = serverLink({ records, store, deliver: (envelope) => host.send(envelope), failed });
  const host = createHost({ ...world, store, seed, externs, link, failed });
  return { host, link, store, records };
}

export interface Browser {
  readonly host: Host;
  readonly link: BrowserLink;
  /** What the views sent the screen, oldest first. */
  readonly screen: Envelope[];
  /** Has the screen send `body` to the view `view`. */
  readonly input: (view: string, body: unknown) => void;
  readonly disconnect: () => void;
}

/** `person`'s browser over `storage`, connected to `server`. */
export function browserOf(
  world: World,
  server: Server,
  person: string,
  storage: Storage = new MemoryStorage(),
): Browser {
  const failed = (instance: string, message: string) =>
    world.failures.push(`${instance}: ${message}`);
  const later = (deliver: () => void) => queueMicrotask(deliver);
  const store = localStorageStore(storage, world.build, person);
  const link = browserLink({
    store,
    up: (frame: Frame) => later(() => server.link.received(person, frame)),
    deliver: (envelope) => host.send(envelope),
    failed,
  });
  const host = createHost({ ...world, store, seed, externs: {}, link, failed });
  const screen: Envelope[] = [];
  host.listen('screen', (envelope) => screen.push(envelope));
  const disconnect = server.link.connect(person, {
    send: (frame) => later(() => link.received(frame)),
  });
  return {
    host,
    link,
    screen,
    input: (view, body) => host.send({ to: view, from: 'screen', body }),
    disconnect,
  };
}
