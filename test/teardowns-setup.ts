/**
 * Binds what every test file needs to the file running, the kits' queued cleanups
 * (test/teardowns.ts) and the watch on a test that hangs (test/hang-watch.ts): vitest runs a setup
 * file before every test file, even unisolated, so its hooks join each file's.
 */

import { afterAll, afterEach, beforeEach } from 'vitest';
import { unwatch, watch } from './hang-watch.ts';
import { fileDone, testDone } from './teardowns.ts';

beforeEach(({ task }) => {
  watch(`${task.file.name} > ${task.name}`, task.timeout);
});
afterEach(testDone);
afterEach(unwatch);
afterAll(fileDone);
