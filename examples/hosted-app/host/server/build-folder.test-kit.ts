/**
 * The leave app built as `npm run hosted-app:prepare` builds it, into a folder of the test's under
 * the gitignored `build/`, where the program's import of `istalang/live` resolves as the hosting's
 * does: once per worker, since every test reads the same build. The scripts' PATH gives the `ista`
 * the package installs.
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Build } from '../world.ts';
import { buildFolder, loadBuild } from './build-folder.ts';

const examples = fileURLToPath(new URL('../../../', import.meta.url));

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

async function buildLeave(): Promise<Build> {
  mkdirSync(buildFolder, { recursive: true });
  const folder = mkdtempSync(join(buildFolder, 'test-'));
  try {
    prepare(folder);
    return await loadBuild(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

let built: Promise<Build> | undefined;

/** The leave app's build. */
export function leaveBuild(): Promise<Build> {
  built ??= buildLeave();
  return built;
}
