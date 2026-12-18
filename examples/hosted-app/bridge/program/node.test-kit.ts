/**
 * The leave app built as `npm run hosted-app:prepare` builds it, and the stub app (stubapp/) as
 * `buildApp` does, each into a folder of the test's under the gitignored `build/`, where the
 * program's import of `istalang/live` resolves as the hosting's does: once per worker, since every
 * test reads the same build. The scripts' PATH gives the `ista` the package installs.
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { buildApp, buildFolder, loadBuild } from './node.ts';
import type { Build } from './world.ts';

const examples = join(import.meta.dirname, '../../..');

/** Builds the leave app into `folder`, as `npm run hosted-app:prepare` does. */
export function prepare(folder: string): void {
  const run = spawnSync('npm', ['run', 'hosted-app:prepare', '--', folder], {
    cwd: examples,
    encoding: 'utf8',
  });
  if (run.status !== 0) {
    throw new Error(`npm run hosted-app:prepare ended ${run.status}: ${run.stderr}`);
  }
}

/** The build `write` writes into a folder of the test's, loaded. */
async function builtIn(write: (folder: string) => void): Promise<Build> {
  mkdirSync(buildFolder, { recursive: true });
  const folder = mkdtempSync(join(buildFolder, 'test-'));
  try {
    write(folder);
    return await loadBuild(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

let leave: Promise<Build> | undefined;
let stub: Promise<Build> | undefined;

/** The leave app's build. */
export function leaveBuild(): Promise<Build> {
  leave ??= builtIn(prepare);
  return leave;
}

/** The stub app's build, an app on stubkit rather than appkit. */
export function stubBuild(): Promise<Build> {
  stub ??= builtIn((folder) => buildApp(join(import.meta.dirname, '../../stubapp'), folder));
  return stub;
}
