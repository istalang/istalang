/**
 * hosted-app's backend, as the hosting mounts it at `/hosted-app/api` (examples/README.md): the
 * server over the leave app's build that `hosted-app:prepare` wrote, served over HTTP, on the wall
 * clock and a memory store, so a restart loses every case. Its duties run as they fall due, for as
 * long as the process lives, unless one breaks: that is logged, and the backend goes on serving.
 *
 * The build is loaded once, as the backend starts; a request that comes first waits for it.
 */

import { stderr } from 'node:process';
import { format } from 'node:util';
import { realTime } from 'istalang/clock';
import type { Connect } from 'vite';
import { httpHandler } from './host/http/server.ts';
import { buildFolder, loadBuild } from './host/server/build-folder.ts';
import { createServer } from './host/server/index.ts';
import { leaveInstallation } from './host/server/installation.ts';
import { idCounter } from './host/world.ts';

const SEED_BYTES = 32;

export function startBackend(): Connect.NextHandleFunction {
  const serving = loadBuild(buildFolder).then((build) =>
    createServer(
      {
        build,
        clock: realTime,
        nextId: idCounter(),
        seed: crypto.getRandomValues(new Uint8Array(SEED_BYTES)),
      },
      leaveInstallation,
    ),
  );
  // Kept for the process's life. A duty that breaks stops the duties only: the process serves every
  // example, so one example's broken duty must not end it.
  serving
    .then((server) => server.keepDuties())
    .catch((error: unknown) => {
      stderr.write(`hosted-app's duties stopped: ${format(error)}\n`);
    });
  const handling = serving.then(httpHandler);
  return (request, response, next) => {
    handling.then((handle) => handle(request, response, next), next);
  };
}
