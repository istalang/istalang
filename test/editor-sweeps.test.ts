/**
 * The one-way editor sweep rule (docs/reuse/testing.md), held mechanically: setting the corpus up,
 * checked in process and by a server, costs more than most sweeps' requests, so every editor sweep
 * registers its share of the slices of `src/editor/lsp/editor-corpus.sweep.ts`, on their one corpus
 * client and workspace. A sweep test file of its own, or a sweep module opening a server or a
 * workspace, would set the corpus up again.
 */

import { dirname, relative } from 'node:path';
import { expect, it } from 'vitest';
import { sourcesMatching, sourceText, spellingsIn } from './spellings.test-kit.ts';

const entry = 'src/editor/lsp/editor-corpus.sweep.ts';

/** What opens a server or a workspace, which the corpus client kit alone does. */
const opening = [
  /\b(?:connectedClient|sharedClient|sharedCorpusClient|serveLanguage)\(|new Workspace\(/u,
];

/** A slice's file name. */
const sliceFile = /\/editor-corpus-\d+\.sweep\.test\.ts$/u;

const sweepTests = sourcesMatching('src/editor/**/*.sweep.test.ts');
const sweepModules = sourcesMatching('src/editor/**/*.sweep.ts').filter((path) => path !== entry);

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
  const listed = sourceText(entry);
  expect(sweepModules.filter((path) => !listed.includes(specifierOf(path)))).toEqual([]);
});

it('opens no server or workspace in an editor sweep module', () => {
  expect(spellingsIn(sweepModules, opening)).toEqual([]);
});
