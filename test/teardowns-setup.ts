/**
 * Binds the kits' queued cleanups (test/teardowns.ts) to the file running: vitest runs a setup
 * file before every test file, even unisolated, so its hooks join each file's.
 */

import { afterAll, afterEach } from 'vitest';
import { fileDone, testDone } from './teardowns.ts';

afterEach(testDone);
afterAll(fileDone);
