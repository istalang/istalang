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

/** Builds the app in the package `folder` (from this folder), as a test file does once. */
export function appBuild(folder: string): Promise<Build> {
  const out = mkdtempSync(join(tmpdir(), 'hosted-app-host-'));
  buildApp(join(import.meta.dirname, folder), out);
  return loadBuild(out);
}

/** Builds the skeleton app. */
export const skeletonBuild = (): Promise<Build> => appBuild('../ista/skeleton');

/** The start key of the app's page `page`, the skeleton's counter by default. */
export const pageRun = (build: Build, page = 'counter'): string =>
  (build.app as { readonly pages: Readonly<Record<string, { readonly run: string }>> }).pages[page]
    ?.run ?? '';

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

/**
 * A clock that stands still until a test moves it (`set`), settling every wait it passes: unlike
 * the toolchain's `ManualClock`, which jumps to whatever is waited until, it holds a timer pending
 * for as long as a test needs.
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
  readonly build: Build;
  readonly clock: ReturnType<typeof heldClock>;
  readonly failures: string[];
  /** Records a failure a host or link reports, as `instance: message`. */
  readonly failed: (instance: string, message: string) => void;
}

export function worldOf(build: Build): World {
  const failures: string[] = [];
  return {
    build,
    clock: heldClock(),
    failures,
    failed: (instance, message) => failures.push(`${instance}: ${message}`),
  };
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
  const link = serverLink({
    records,
    store,
    deliver: (envelope) => host.send(envelope),
    failed: world.failed,
  });
  const host = createHost({ ...world, store, seed, externs, link });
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

/** How a browser reaches the server: what it sends up, and its link's frames down until it stops. */
export type Transport = (received: (frame: Frame) => void) => {
  readonly up: (envelope: Envelope) => void;
  readonly disconnect: () => void;
};

/** `person`'s browser joined to `server` in memory, each frame crossing on a later microtask. */
const inMemory =
  (server: Server, person: string): Transport =>
  (received) => {
    const later = (deliver: () => void) => queueMicrotask(deliver);
    return {
      up: (envelope) => later(() => server.link.received(person, envelope)),
      disconnect: server.link.connect(person, { send: (frame) => later(() => received(frame)) }),
    };
  };

export interface BrowserOptions {
  readonly storage?: Storage;
  readonly transport?: Transport;
}

/** `person`'s browser over `storage`, connected to `server` (in memory unless `transport` says). */
export function browserOf(
  world: World,
  server: Server,
  person: string,
  { storage = new MemoryStorage(), transport = inMemory(server, person) }: BrowserOptions = {},
): Browser {
  const store = localStorageStore(storage, world.build, person);
  const { up, disconnect } = transport((frame) => link.received(frame));
  const link = browserLink({ store, up, deliver: (envelope) => host.send(envelope) });
  const host = createHost({ ...world, store, seed, externs: {}, link });
  const screen: Envelope[] = [];
  host.listen('screen', (envelope) => screen.push(envelope));
  return {
    host,
    link,
    screen,
    input: (view, body) => host.send({ to: view, from: 'screen', body }),
    disconnect,
  };
}
