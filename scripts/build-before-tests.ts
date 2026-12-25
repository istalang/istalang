/**
 * Builds the package before the slow project's tests run, so what runs the build (the CLI as a
 * process, built modules, the package's exports, benchmarks) runs the code under test, rather than
 * whatever an earlier build left behind. It runs `npm run build`, the one home of what a build is,
 * and tells the project's tests it did (test/built-modules.test-kit.ts).
 *
 * The build ends by linking `ista` into `node_modules/.bin`: an install before the first build finds
 * nothing to link. The link is the checkout's own, since a build refuses a checkout without an
 * install of its own (scripts/own-install.ts).
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Whether the package was built before this project's tests run. */
    readonly built: boolean;
  }
}

export async function setup(project: TestProject): Promise<void> {
  await promisify(execFile)('npm', ['run', '--silent', 'build']);
  project.provide('built', true);
}
