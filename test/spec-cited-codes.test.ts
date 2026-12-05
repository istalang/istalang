/**
 * Every diagnostic code the spec cites, as `(5841)` or `(error 5841)`, is one a catalog declares,
 * so renumbering or retiring a code fails here instead of leaving the spec pointing at nothing.
 */

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { documentPaths } from './corpus/spec-examples.ts';
import { catalogPaths } from './diagnostic-catalogs.ts';

const root = new URL('../', import.meta.url);
const declaredCode = /\bcode: (?<code>\d{4})\b/gu;
const citedCode = /\((?:\w+ )?(?<code>[1-5]\d{3})\)/gu;

/** Every `code: NNNN` any phase's catalog declares. */
const declared = new Set(
  catalogPaths.flatMap((path) =>
    [...readFileSync(new URL(path, root), 'utf8').matchAll(declaredCode)].map((match) =>
      Number(match.groups?.code),
    ),
  ),
);

const cited = documentPaths.flatMap((path) =>
  [...readFileSync(new URL(path, root), 'utf8').matchAll(citedCode)].map((match) => ({
    path,
    code: Number(match.groups?.code),
  })),
);

it('finds the catalogs and the citations it checks', () => {
  expect(declared.size).toBeGreaterThan(100);
  expect(cited.length).toBeGreaterThan(5);
});

it('declares every code the spec cites', () => {
  expect(cited.filter(({ code }) => !declared.has(code))).toEqual([]);
});
