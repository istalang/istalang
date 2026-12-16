/**
 * The one-way editor sweep rule (docs/reuse/testing.md), held mechanically: setting the corpus up,
 * checked in process and by a server, costs more than most sweeps' requests, so every editor sweep
 * registers its share of the slices of `src/editor/lsp/editor-corpus.sweep.ts`, on their one corpus
 * client and workspace. A sweep test file of its own would set the corpus up again, and a sweep
 * module the slices don't list would never run. That no sweep module opens a server or workspace
 * of its own is run-path.test.ts's, beside the other rules held by what files spell.
 */

import { globSync, readFileSync } from 'node:fs';
import { dirname, relative } from 'node:path';
import { expect, it } from 'vitest';

const root = new URL('../', import.meta.url);

const entry = 'src/editor/lsp/editor-corpus.sweep.ts';

/** A slice's file name. */
const sliceFile = /\/editor-corpus-\d+\.sweep\.test\.ts$/u;

const sweepTests = globSync('src/editor/**/*.sweep.test.ts', { cwd: root });
const sweepModules = globSync('src/editor/**/*.sweep.ts', { cwd: root }).filter(
  (path) => path !== entry,
);

/** How the entry imports the module at `path`. */
function specifierOf(path: string): string {
  const from = relative(dirname(entry), path);
  return `'${from.startsWith('.') ? from : `./${from}`}'`;
}

it('reads the editor sweeps it checks', () => {
  expect(sweepTests.length).toBeGreaterThan(0);
  expect(sweepModules.length).toBeGreaterThan(5);
});

it('runs editor sweeps in the editor corpus slices alone', () => {
  expect(sweepTests.filter((path) => !sliceFile.test(path))).toEqual([]);
});

it('lists every editor sweep module in the slices', () => {
  const listed = readFileSync(new URL(entry, root), 'utf8');
  expect(sweepModules.filter((path) => !listed.includes(specifierOf(path)))).toEqual([]);
});
