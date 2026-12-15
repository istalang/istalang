/**
 * Every phase's diagnostic catalog, found by its file's name rather than imported: the tests that
 * read them check what users read (messages, codes) as text, against the docs, so a new catalog
 * joins them without being listed.
 */

import { readdirSync, readFileSync } from 'node:fs';
import type { Severity } from '../src/foundation/diagnostics/diagnostic.ts';

const catalogFile = /(?:^|\/)diagnostics(?:\/[^/]+)?\.ts$/u;

/** Each catalog's path, relative to the repository's root. */
export const catalogPaths: readonly string[] = readdirSync(new URL('../src/', import.meta.url), {
  recursive: true,
  encoding: 'utf8',
})
  .filter((path) => catalogFile.test(path) && !path.includes('.test'))
  .map((path) => `src/${path}`)
  .sort();

/** A code a catalog declares, with its severity. */
interface DeclaredCode {
  readonly code: number;
  readonly severity: Severity;
}

/** A catalog entry's code, and its severity when it states one, written right after the code. */
const declaredCode = /\bcode: (?<code>\d{4}),(?:\s*severity: '(?<severity>\w+)')?/gu;

/** Every code any phase's catalog declares, an error unless its entry says otherwise. */
export const declaredCodes: readonly DeclaredCode[] = catalogPaths.flatMap((path) =>
  [...readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').matchAll(declaredCode)].map(
    ({ groups }) => ({
      code: Number(groups?.code),
      severity: (groups?.severity ?? 'error') as Severity,
    }),
  ),
);
