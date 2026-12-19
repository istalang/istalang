/**
 * What the platform does with an app's slots (contract/app.ista `App`), reading its value and
 * starting its keys, running no ista of its own:
 *
 * - `GET /me` lists the pages and services whose `who` admits the session's person, and their
 *   notices. `who` only filters what is listed: what a person may do, the app's code checks.
 * - `POST /pages/:page` starts the page's context for the person, once (`page:<page>:<person>`);
 *   `POST /services/:service` starts the service in a new context each time. Each answers the
 *   context's name, whose views the page shows.
 * - Schedules: each schedule's `keep` runs in a context of its own, started once, and tells the
 *   platform when it is due (`"schedules"`); the platform starts its `run` then.
 */

import { Hono } from 'hono';
import type { Executor } from '../../host/executor/executor.ts';
import type { Message } from '../../host/executor/messages.ts';
import { members, personOf, viewerOf } from '../installation/installation.ts';

type Who =
  | { readonly _type: 'Everyone' }
  | { readonly _type: 'Roles'; readonly roles: readonly { readonly _type: string }[] };

interface Slot {
  readonly title: string;
  readonly description?: string;
  readonly who: Who;
  readonly run: string;
}

interface AppValue {
  readonly pages: Readonly<Record<string, Slot>>;
  readonly services: Readonly<Record<string, Slot>>;
  readonly schedules: Readonly<Record<string, { readonly when: unknown; readonly run: string }>>;
  readonly keep: string;
}

const admits = (who: Who, person: string) =>
  who._type === 'Everyone' ||
  who.roles.some((role) => members.find(({ id }) => id === person)?.roles.includes(role._type));

const listed = (slots: Readonly<Record<string, Slot>>, person: string) =>
  Object.entries(slots)
    .filter(([, slot]) => admits(slot.who, person))
    .map(([key, { title, description }]) => ({ key, title, description }));

const NOT_FOUND = 404;
const UNAUTHORIZED = 401;

/** The platform's routes over `executor`'s app, the session's person read by `personOf`. */
export function slotRoutes(executor: Executor, noticesOf: (person: string) => readonly string[]) {
  const app = executor.app as unknown as AppValue;
  const started = async (name: string, slot: Slot | undefined, person: string) => {
    if (slot !== undefined && !executor.has(name)) {
      await executor.start(name, slot.run, [viewerOf(person)]);
    }
    return slot === undefined ? undefined : name;
  };
  // biome-ignore lint/style/useNamingConvention: hono names a context's values `Variables`.
  return new Hono<{ Variables: { person: string } }>()
    .use((c, next) => {
      const person = personOf(c.req.raw);
      if (person === undefined) {
        return Promise.resolve(c.body(null, UNAUTHORIZED));
      }
      c.set('person', person);
      return next();
    })
    .get('/me', (c) => {
      const person = c.get('person');
      return c.json({
        pages: listed(app.pages, person),
        services: listed(app.services, person),
        notices: noticesOf(person),
      });
    })
    .post('/pages/:page', async (c) => {
      const page = c.req.param('page');
      const person = c.get('person');
      const context = await started(`page:${page}:${person}`, app.pages[page], person);
      return context === undefined ? c.body(null, NOT_FOUND) : c.json({ context });
    })
    .post('/services/:service', async (c) => {
      const service = c.req.param('service');
      const person = c.get('person');
      const name = `service:${service}:${person}:${crypto.randomUUID()}`;
      const context = await started(name, app.services[service], person);
      return context === undefined ? c.body(null, NOT_FOUND) : c.json({ context });
    });
}

/** Keeps `executor`'s app's schedules: each `keep` started once, each run started when due. */
export async function keepSchedules(executor: Executor): Promise<void> {
  const app = executor.app as unknown as AppValue;
  // A start reports its own failure (host/executor), so none is awaited here.
  executor.listen('schedules', async ({ body }: Message) => {
    const { schedule, at } = body as { readonly schedule: string; readonly at: string };
    const run = app.schedules[schedule]?.run;
    if (run !== undefined) {
      await executor.start(`schedule:${schedule}:${at}`, run, [at]);
    }
  });
  for (const [schedule, { when }] of Object.entries(app.schedules)) {
    const name = `schedule:${schedule}`;
    if (!executor.has(name)) {
      // biome-ignore lint/performance/noAwaitInLoops: one schedule's keep started at a time.
      await executor.start(name, app.keep, [schedule, when]);
    }
  }
}
