/**
 * Cleanups a kit schedules for the end of the test, or the test file, running now. Both projects
 * run their files unisolated (vitest.config.ts): a kit module is evaluated once per worker, so a
 * hook it registers at its top level binds to the first test file importing it alone, and every
 * later file's servers and directories would outlive it. Kits queue cleanups here instead, and
 * test/teardowns-setup.ts, which vitest runs before every file, drains them after each test and
 * each file.
 *
 * What a kit keeps in module state for every file of a worker (a project written once, a program
 * checked once) lives as long as the worker: `whenWorkerDone`.
 */

import process from 'node:process';

type Cleanup = () => unknown;

const afterTest: Cleanup[] = [];
const afterFile: Cleanup[] = [];

/** Runs `cleanup` once the test running now is done, or the next one is when none runs yet. */
export function whenTestDone(cleanup: Cleanup): void {
  afterTest.push(cleanup);
}

/** Runs `cleanup` once the test file running now is done. */
export function whenFileDone(cleanup: Cleanup): void {
  afterFile.push(cleanup);
}

/** Runs `cleanup`, which must be synchronous, when the worker's process exits. */
export function whenWorkerDone(cleanup: () => void): void {
  process.once('exit', cleanup);
}

/** Runs and forgets the cleanups queued for the end of a test. */
export async function testDone(): Promise<void> {
  await drained(afterTest);
}

/** Runs and forgets the cleanups queued for the end of a file. */
export async function fileDone(): Promise<void> {
  await drained(afterFile);
}

async function drained(queued: Cleanup[]): Promise<void> {
  await Promise.all(queued.splice(0).map((cleanup) => cleanup()));
}
