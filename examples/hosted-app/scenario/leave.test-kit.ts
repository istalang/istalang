/**
 * The leave app's world for the scenario tests: its build made once per test file, the backend
 * (platform/backend.ts) on a clock that stands still until a test moves it, and people connected to
 * it as the page connects them (platform/web/connect.ts), over HTTP or calling it in process.
 */

import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { memoryStore } from 'istalang/store';
import type { Build } from '../host/build/build.ts';
import { buildApp, loadBuild } from '../host/build/on-disk.ts';
import { MemoryStorage, settle, type World, worldOf } from '../host/host.test-kit.ts';
import { createBackend } from '../platform/backend.ts';
import { textOf } from '../platform/components/nodes.ts';
import { connectPerson } from '../platform/web/connect.ts';
import { type Place, pageViews, placedAt } from '../platform/web/places.ts';

/** Builds the app in `ista/<folder>` into the package's `build/`, where a page test's loader finds it. */
export function appBuild(folder = 'leave'): Promise<Build> {
  const tests = join(import.meta.dirname, '../build/tests');
  mkdirSync(tests, { recursive: true });
  const out = mkdtempSync(join(tests, `${folder}-`));
  buildApp(join(import.meta.dirname, '../ista', folder), out);
  return loadBuild(out);
}

/** 2027-01-01, before the yearly reset falls. */
const NEW_YEAR = BigInt(Date.parse('2027-01-01T00:00:00Z'));

/** How people reach the backend: its hono app called in process, or a server on a port. */
export type Transport = 'in process' | 'http';

/** The backend with leave installed, and `others` beside it, people reaching it over `transport`. */
export async function leaveWorld(
  build: Build,
  transport: Transport = 'in process',
  others: ReadonlyMap<string, Build> = new Map(),
) {
  const world: World = { ...worldOf(build), builds: new Map([['leave', build], ...others]) };
  world.clock.set(NEW_YEAR);
  const backend = await createBackend({ ...world, store: memoryStore(), views: new Map() });
  const served = transport === 'http' ? await servedOverHttp(backend.app.fetch) : undefined;
  const reach = served ?? {
    api: 'http://backend',
    fetch: ((input: string, init?: RequestInit) =>
      backend.app.request(input, init)) as typeof fetch,
  };
  const people: ReturnType<typeof personIn>[] = [];
  const settled = async () => {
    // Requests over a port take a turn of the event loop each way: rounds until a round ran nothing.
    for (let round = 0; round < (served === undefined ? 1 : 5); round += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: each round lets the last one's requests cross.
      await settle(backend.executor, ...people.map((person) => person.browser.executor));
    }
  };
  const connect = (id: string, storage: Storage = new MemoryStorage()) => {
    const person = personIn(connectPerson({ ...world, ...reach, storage }, id));
    people.push(person);
    return person;
  };
  const close = () => {
    for (const person of people) {
      person.browser.close();
    }
    served?.close();
  };
  return { world, backend, connect, settled, close };
}

/** `fetch` served over HTTP on a free port, and how to reach it. */
async function servedOverHttp(fetched: (request: Request) => Response | Promise<Response>) {
  const { promise, resolve } = Promise.withResolvers<{ readonly port: number }>();
  const server = serve({ fetch: fetched, port: 0 }, resolve);
  const { port } = await promise;
  return { api: `http://127.0.0.1:${port}`, fetch, close: () => server.close() };
}

/** A person as the page connects them, with what the tests read of their views. */
function personIn(person: ReturnType<typeof connectPerson>) {
  /** The views moved to the person, placed as `place`. */
  const placed = (place: Place) => placedAt(person.browser.views(), place);
  return {
    ...person,
    placed,
    /** The views of `app`'s page `page`. */
    pageOf: (app: string, page: string) => pageViews(person.browser.views(), app, page),
    /** What the view last drew, as text. */
    shown: (view: string) => textOf(person.screen.output(view)?.drawing),
  };
}
