/**
 * Binds what every test file needs to the file running, the kits' queued cleanups
 * (test/teardowns.ts) and the watch on a test that hangs (test/hang-watch.ts): vitest runs a setup
 * file before every test file, even unisolated, so its hooks join each file's.
 */

import { afterAll, afterEach, beforeEach, expect } from 'vitest';
import { watchFile, watchTest } from './hang-watch.ts';
import { fileDone, testDone } from './teardowns.ts';

// biome-ignore lint/suspicious/noMisplacedAssertion: it asserts nothing, but asks which file runs.
watchFile(expect.getState().testPath ?? 'A test file');
beforeEach(({ task }) => watchTest(`${task.file.name} > ${task.name}`, task.timeout));
// Registered first, so run last: the kits' cleanups are the test's own.
afterEach(({ task }) => watchFile(task.file.name));
afterEach(testDone);
afterAll(fileDone);
