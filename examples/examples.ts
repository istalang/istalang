/**
 * What the examples package holds, found by convention rather than listed anywhere: its examples,
 * their pages and their preparations. vite.config.ts serves them, prepare.ts prepares them, and
 * test/examples.slow.test.ts checks every example's Istalang packages.
 *
 * - **An example is a top-level folder** of the package, every one but hidden folders, installed
 *   packages and the build's output (`notExamples`).
 * - **A page** is an example with an `index.html` at its top, served at `/<folder>/` and titled by
 *   its `<title>`.
 * - **A preparation** is a `<folder>:prepare` script in the package's manifest (a build of what the
 *   page imports), run before `dev` and `build`.
 *
 * It imports nothing but Node, so a test or script reads the examples without loading Vite.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The build's output folder, under the package. */
export const buildFolder = 'dist';

/** Top-level folders that are no example: installed packages and the build's output. */
const notExamples = new Set(['node_modules', buildFolder]);

/** An example with a page. */
export interface ExamplePage {
  readonly folder: string;
  readonly title: string;
}

/** Every example of the package at `root`, by folder name, in name order. */
export function exampleFolders(root: string): readonly string[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .filter((name) => !notExamples.has(name))
    .toSorted();
}

const titleTag = /<title>(?<title>[^<]*)<\/title>/u;

/** The examples of the package at `root` that have a page. */
export function examplePages(root: string): readonly ExamplePage[] {
  return exampleFolders(root).flatMap((folder) => {
    const page = join(root, folder, 'index.html');
    if (!existsSync(page)) {
      return [];
    }
    const title = titleTag.exec(readFileSync(page, 'utf8'))?.groups?.title?.trim() || folder;
    return [{ folder, title }];
  });
}

/** The `<folder>:prepare` scripts of the package at `root`, one per example declaring one. */
export function preparationsOf(root: string): readonly string[] {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    readonly scripts?: Readonly<Record<string, string>>;
  };
  const scripts = manifest.scripts ?? {};
  return exampleFolders(root)
    .map((folder) => `${folder}:prepare`)
    .filter((name) => name in scripts);
}

/** Runs every preparation of the package at `root` in order; throws at the first that fails. */
export function runPreparations(root: string): void {
  for (const script of preparationsOf(root)) {
    const run = spawnSync('npm', ['run', script], { cwd: root, stdio: 'inherit' });
    if (run.status !== 0) {
      throw new Error(`npm run ${script} ended ${run.status}`);
    }
  }
}
