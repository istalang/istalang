/**
 * Every phase's diagnostic catalog, found by its file's name rather than imported: the tests that
 * read them check what users read (messages, codes) as text, against the docs, so a new catalog
 * joins them without being listed.
 */

import { readdirSync } from 'node:fs';

const catalogFile = /(?:^|\/)diagnostics(?:\/[^/]+)?\.ts$/u;

/** Each catalog's path, relative to the repository's root. */
export const catalogPaths: readonly string[] = readdirSync(new URL('../src/', import.meta.url), {
  recursive: true,
  encoding: 'utf8',
})
  .filter((path) => catalogFile.test(path) && !path.includes('.test'))
  .map((path) => `src/${path}`)
  .sort();
