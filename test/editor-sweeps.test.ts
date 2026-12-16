/**
 * The one-way editor sweep rule (docs/reuse/testing.md), held mechanically: setting the corpus up,
 * checked in process and by a server, costs more than most sweeps' requests, so every editor sweep
 * registers its share of the slices of `src/editor/lsp/editor-corpus.sweep.ts`, on their one corpus
 * client and workspace. A sweep test file of its own, or a sweep module opening a server or a
 * workspace, would set the corpus up again.
 */

import { globSync, readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { expect, it } from 'vitest';

const root = new URL('../', import.meta.url);

const entry = 'src/editor/lsp/editor-corpus.sweep.ts';

/** What opens a server or a workspace, which the corpus client kit alone does. */
const opening =
  /\b(?:connectedClient|sharedClient|sharedCorpusClient|serveLanguage)\(|new Workspace\(/u;

/** A slice's file name. */
const sliceFile = /\/editor-corpus-\d+\.sweep\.test\.ts$/u;

const sweepTests = globSync('src/editor/**/*.sweep.test.ts', { cwd: root });
const sweepModules = globSync('src/editor/**/*.sweep.ts', { cwd: root }).filter(
  (path) => path !== entry,
);

it('reads the editor sweeps it checks', () => {
  expect(sweepTests.length).toBeGreaterThan(0);
  expect(sweepModules.length).toBeGreaterThan(5);
});

it('runs editor sweeps in the editor corpus slices alone', () => {
  expect(sweepTests.filter((path) => !sliceFile.test(path))).toEqual([]);
});

it('lists every editor sweep module in the slices, none opening a server or workspace', () => {
  const listed = readFileSync(new URL(entry, root), 'utf8');
  const strays = sweepModules.flatMap((path) => {
    const imported = `'./${relative('src/editor/lsp', path)}'`;
    const found = opening.exec(readFileSync(new URL(path, root), 'utf8'));
    return [
      ...(listed.includes(imported) ? [] : [`${path}: not in ${entry}`]),
      ...(found === null ? [] : [`${path}: ${found[0]}`]),
    ];
  });
  expect(strays).toEqual([]);
});
