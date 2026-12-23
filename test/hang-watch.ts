/**
 * Kills the worker of a test that never yields, a little past the test's own limit: the limit's
 * timer waits in the very thread an endless loop holds, so it can't end one. A thread beside the
 * tests watches instead, told each test's name and limit as it starts (test/teardowns-setup.ts);
 * the worker's death fails the run, the test named here.
 *
 * A test that yields is ended by its own limit first, so only a hang reaches this. A loop as a file
 * loads is no test's: the run's limit ends it (test/run-limits.ts).
 */

import { Worker } from 'node:worker_threads';

/** How long past its limit a test's worker is left, for the test's own timer to end it first. */
const graceMs = 5000;

/** The watching thread: one message sets the test to watch, the next replaces it. */
const watching = `
  const { parentPort } = require('node:worker_threads');
  const { writeSync } = require('node:fs');
  let timer;
  parentPort.on('message', (test) => {
    clearTimeout(timer);
    if (test !== undefined) {
      timer = setTimeout(() => {
        writeSync(2, '\\n' + test.name + ' never yielded and passed its limit of ' + test.limit / 1000 + ' s: its worker was killed (test/hang-watch.ts).\\n');
        process.kill(process.pid, 'SIGKILL');
      }, test.limit + test.grace);
    }
  });
`;

let watcher: Worker | undefined;

/** Watches the test `name` from now until `unwatch`, or the next. */
export function watch(name: string, limit: number): void {
  watcher ??= started();
  watcher.postMessage({ name, limit, grace: graceMs });
}

/** Watches no test. */
export function unwatch(): void {
  watcher?.postMessage(undefined);
}

function started(): Worker {
  const thread = new Worker(watching, { eval: true });
  thread.unref();
  return thread;
}
