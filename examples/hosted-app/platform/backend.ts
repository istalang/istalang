/**
 * hosted-app's backend: the host's server (host/server) over the leave app's build, with the mock
 * installation's externs and the platform's routes beside the host's `/messages`, its schedules kept.
 */

import { Hono } from 'hono';
import { createServer, type ServerOptions } from '../host/server/server.ts';
import { installationOf, personOf } from './installation/installation.ts';
import { keepSchedules, slotRoutes } from './slots/slots.ts';

export async function createBackend(options: Omit<ServerOptions, 'externs' | 'personOf'>) {
  const installation = installationOf(options.clock);
  const server = createServer({ ...options, externs: installation.externs, personOf });
  await keepSchedules(server.executor);
  const app = new Hono()
    .route('/', server.app)
    .route('/', slotRoutes(server.executor, installation.noticesOf));
  return { ...server, installation, app };
}
