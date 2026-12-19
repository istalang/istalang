/**
 * hosted-app's backend as the hosting mounts it at `/hosted-app/api` (examples/README.md), over the
 * builds `hosted-app:prepare` wrote, on the wall clock and memory stores: a restart loses every case.
 * A request that comes before the build is loaded waits for it.
 */

import { join } from 'node:path';
import { stderr } from 'node:process';
import { getRequestListener } from '@hono/node-server';
import { realTime } from 'istalang/clock';
import { memoryStore } from 'istalang/store';
import type { Connect } from 'vite';
import { loadBuild } from './host/build/on-disk.ts';
import { createBackend } from './platform/backend.ts';
import { INSTALLED } from './platform/installation/installed.ts';

const SEED_BYTES = 32;

async function backend() {
  const builds = await Promise.all(
    Object.keys(INSTALLED).map(
      async (name) => [name, await loadBuild(join(import.meta.dirname, 'build', name))] as const,
    ),
  );
  const { app } = await createBackend({
    builds: new Map(builds),
    store: memoryStore(),
    views: new Map(),
    clock: realTime,
    seed: crypto.getRandomValues(new Uint8Array(SEED_BYTES)),
    failed: (instance, reason) => stderr.write(`hosted-app: ${instance}: ${reason}\n`),
  });
  return getRequestListener(app.fetch);
}

export function startBackend(): Connect.NextHandleFunction {
  const listening = backend();
  return (request, response, next) => {
    listening.then((listen) => listen(request, response), next);
  };
}
