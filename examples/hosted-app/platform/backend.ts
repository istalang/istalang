/**
 * hosted-app's backend: the host's server (host/server) over the installed apps' builds, with the mock
 * installation's externs and the platform's routes beside the host's `/messages`, every app installed.
 */

import { Hono } from 'hono';
import { createServer, type ServerOptions } from '../host/server/server.ts';
import { installationOf, personOf } from './installation/installation.ts';
import { installApps, slotRoutes } from './slots/slots.ts';

export async function createBackend(options: Omit<ServerOptions, 'externs' | 'personOf'>) {
  const installation = installationOf(options.clock);
  const server = createServer({ ...options, externs: installation.externsOf, personOf });
  await installApps(server.executor, [...options.builds.keys()]);
  const routes = slotRoutes(server.executor, installation.registry, installation.noticesOf);
  const app = new Hono().route('/', server.app).route('/', routes);
  return { ...server, installation, app };
}
