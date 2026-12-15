/**
 * Every phase's diagnostic catalog, found by its file's name rather than imported: the tests that
 * read them check what users read (messages, codes) as text, against the docs, so a new catalog
 * joins them without being listed.
 */

import { readdirSync } from 'node:fs';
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

/** Whether `value` is a catalog's factory, or a template a catalog's part declares. */
function isDeclared(
  value: unknown,
): value is { readonly code: number; readonly severity?: Severity } {
  return (
    (typeof value === 'function' || (typeof value === 'object' && value !== null)) &&
    typeof (value as { code?: unknown }).code === 'number'
  );
}

/**
 * Every code any phase's catalog declares, an error unless it says otherwise, read from the
 * catalogs' own entries: a catalog module's factories, a part's templates.
 */
export const declaredCodes: readonly DeclaredCode[] = [
  ...new Map(
    (
      await Promise.all(
        catalogPaths.map(async (path) =>
          Object.values(
            (await import(new URL(`../${path}`, import.meta.url).href)) as Record<string, unknown>,
          ),
        ),
      )
    )
      .flat()
      .flatMap((exported) =>
        typeof exported === 'object' && exported !== null ? Object.values(exported) : [],
      )
      .filter(isDeclared)
      .map(({ code, severity = 'error' }) => [code, { code, severity }] as const),
  ).values(),
];
