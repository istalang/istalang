/**
 * Every diagnostic code the spec cites, as `(5841)` or `(error 5841)`, is one a catalog declares,
 * so renumbering or retiring a code fails here instead of leaving the spec pointing at nothing.
 */

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { declaredCodes } from './diagnostic-catalogs.ts';
import { documentPaths } from './spec-examples.ts';

const root = new URL('../', import.meta.url);
const citedCode = /\((?:\w+ )?(?<code>[1-5]\d{3})\)/gu;

/** Every code any phase's catalog declares. */
const declared = new Set(declaredCodes.map(({ code }) => code));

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
