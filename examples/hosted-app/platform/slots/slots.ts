/**
 * What the platform does with the installed apps (contract/app.ista), sending each app's process
 * messages and starting nothing but its `init`:
 *
 * - `GET /me` lists every app's pages and services whose roles admit the session's person, and their
 *   notices. Roles only filter what is listed: what a person may do, the app's code checks.
 * - `POST /pages/:app/:page` and `POST /services/:app/:service` send the app's process `Open` and
 *   `Start`, which spawns the page's process (once per person) or the service's.
 * - Installing an app starts its `init` in a context named after it, once; every later server start
 *   sends that context `Boot`, so it registers again.
 */

import { Hono } from 'hono';
import type { Executor } from '../../host/executor/executor.ts';
import { holds, personOf, viewerOf } from '../installation/installation.ts';
import type { registryOf, Slot } from './registry.ts';

const UNAUTHORIZED = 401;
const NO_CONTENT = 204;

/** The start an app is installed with: its entry module's `init` (messaging-design.md §0). */
export const INIT = '/pkg/app.init()';

/** The platform's routes over `executor`'s apps, as `registry` has them. */
export function slotRoutes(
  executor: Executor,
  registry: ReturnType<typeof registryOf>,
  noticesOf: (person: string) => readonly string[],
) {
  const admits = (person: string) => (slot: Slot) =>
    slot.roles === null || slot.roles.some((role) => holds(person, slot.app, role));
  const tell = (app: string, body: unknown) => executor.send({ to: app, from: 'platform', body });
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
      return c.json({ ...registry.listed(admits(person)), notices: noticesOf(person) });
    })
    .post('/pages/:app/:page', (c) => {
      const viewer = viewerOf(c.get('person'));
      tell(c.req.param('app'), { _type: 'Open', page: c.req.param('page'), viewer });
      return c.body(null, NO_CONTENT);
    })
    .post('/services/:app/:service', (c) => {
      const viewer = viewerOf(c.get('person'));
      tell(c.req.param('app'), { _type: 'Start', service: c.req.param('service'), viewer });
      return c.body(null, NO_CONTENT);
    });
}

/** Installs `apps`: each one's `init` started in its own context, once, then told `Boot`. */
export async function installApps(executor: Executor, apps: readonly string[]): Promise<void> {
  for (const app of apps) {
    if (executor.has(app)) {
      executor.send({ to: app, from: 'platform', body: { _type: 'Boot' } });
    } else {
      // biome-ignore lint/performance/noAwaitInLoops: each app installed in turn.
      await executor.start(app, app, INIT, []);
    }
  }
  // Registered again before anything is listed.
  await executor.idle();
}
