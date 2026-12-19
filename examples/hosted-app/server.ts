/**
 * hosted-app's backend, as the hosting mounts it at `/hosted-app/api` (examples/README.md),
 * composing the bridge and the mock platform: the bridge's server over the leave app's build that
 * `hosted-app:prepare` wrote, served over HTTP beside the platform's `me`, on the wall clock and a
 * memory store, so a restart loses every case. The platform's duties run as they fall due, for as
 * long as the process lives, unless one breaks: that is logged, and the backend goes on serving.
 *
 * The build is loaded once, as the backend starts; a request that comes first waits for it.
 */

import { stderr } from 'node:process';
import { format } from 'node:util';
import { realTime } from 'istalang/clock';
import type { Connect } from 'vite';
import { httpHandler } from './bridge/http/server.ts';
import { buildFolder, loadBuild } from './bridge/program/node.ts';
import { idCounter } from './bridge/program/world.ts';
import { createServer } from './bridge/server/index.ts';
import { meHandler } from './platform/http/server.ts';
import { createPlatform } from './platform/index.ts';
import { leaveInstallation } from './platform/installation.ts';

const SEED_BYTES = 32;

async function backend() {
  const world = {
    build: await loadBuild(buildFolder),
    clock: realTime,
    nextId: idCounter(),
    seed: crypto.getRandomValues(new Uint8Array(SEED_BYTES)),
  };
  const platform = createPlatform(world, leaveInstallation);
  const server = createServer(world, platform.seam, (error) => {
    stderr.write(`hosted-app: ${format(error)}\n`);
  });
  // Kept for the process's life. A duty that breaks stops the duties only: the process serves every
  // example, so one example's broken duty must not end it.
  platform.duties.keep(server).catch((error: unknown) => {
    stderr.write(`hosted-app's duties stopped: ${format(error)}\n`);
  });
  const views = httpHandler(server);
  const me = meHandler(platform.me);
  const handle: Connect.NextHandleFunction = (request, response, next) =>
    views(request, response, (error) =>
      error === undefined ? me(request, response, next) : next(error),
    );
  return handle;
}

export function startBackend(): Connect.NextHandleFunction {
  const handling = backend();
  return (request, response, next) => {
    handling.then((handle) => handle(request, response, next), next);
  };
}
