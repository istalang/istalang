/**
 * Kills the worker of a test that never yields, a little past the test's own limit: the limit's
 * timer waits in the very thread an endless loop holds, so it can't end one. A thread beside the
 * tests watches instead: the tests' thread tells it every second that it still yields, and one
 * silent for longer than the limit of the test it runs is killed; the worker's death fails the run,
 * the test named here.
 *
 * Silence is the measure, not a test's time, so a slow hook or a test of no limit is left alone
 * while it yields (one blocking past the test's limit is not), and a loop outside any test, as a file loads or in a file's own hooks, is ended
 * too, past the long limit.
 */

import { Worker } from 'node:worker_threads';
import { longTestTimeout } from './timeouts.ts';

/** How long past its limit a test's worker is left, for the test's own timer to end it first. */
const graceMs = 5000;

const pingMs = 1000;

/** What the tests' thread runs, and how long it may stay silent. */
interface Watched {
  readonly name: string;
  readonly silence: number;
}

/** The watching thread: a message is a sign of life, one naming what runs next replaces it. */
const watching = `
  const { parentPort } = require('node:worker_threads');
  const { writeSync } = require('node:fs');
  let watched;
  let timer;
  parentPort.on('message', (next) => {
    watched = next ?? watched;
    clearTimeout(timer);
    timer = setTimeout(() => {
      writeSync(2, '\\n' + watched.name + ' never yielded and passed its limit of ' + watched.silence / 1000 + ' s: its worker was killed (test/hang-watch.ts).\\n');
      process.kill(process.pid, 'SIGKILL');
    }, watched.silence + ${graceMs});
  });
`;

let watcher: Worker | undefined;

/** Watches the test `name` of limit `limit`, none where it is no time, until told of the next. */
export function watchTest(name: string, limit: number): void {
  const isLimited = limit > 0 && Number.isFinite(limit);
  watch({ name, silence: isLimited ? limit : longTestTimeout });
}

/** Watches what `file` runs outside its tests, and whatever follows it. */
export function watchFile(file: string): void {
  watch({ name: file, silence: longTestTimeout });
}

function watch(watched: Watched): void {
  watcher ??= started();
  watcher.postMessage(watched);
}

function started(): Worker {
  const thread = new Worker(watching, { eval: true });
  thread.unref();
  setInterval(() => thread.postMessage(undefined), pingMs).unref();
  return thread;
}
