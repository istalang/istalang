/**
 * Cleanups a kit schedules for the end of the test, or the test file, running now. The quick
 * project runs its files unisolated (vitest.config.ts), and a kit serves both projects: there a
 * kit module is evaluated once per worker, so a hook it registers at its top level binds to the first test file importing it alone, and every
 * later file's servers and directories would outlive it. Kits queue cleanups here instead, and
 * test/teardowns-setup.ts, which vitest runs before every file, drains them after each test and
 * each file.
 *
 * A worker has no such boundary: vitest stops a fork with SIGTERM, so its process's exit listeners
 * never run. What must outlive every file and be removed (a project on disk) belongs to the run: a
 * global setup writes it and removes it in its teardown, handing it to the workers with `provide`.
 */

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
