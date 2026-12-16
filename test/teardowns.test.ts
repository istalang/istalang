/**
 * The one-way teardown rule (docs/reuse/testing.md), held mechanically: no module but a test file or
 * a setup file registers a vitest hook at its top level, since a module shared by a worker's files
 * is evaluated once, binding such a hook to the first file alone (test/teardowns.ts).
 */

import { globSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const root = new URL('../', import.meta.url);

const topLevelHook = /^(?:afterAll|afterEach|beforeAll|beforeEach)\(/mu;

/** Test files and setup files, whose hooks bind to the file running. */
const ownFile = /\.test\.ts$|[-.]setup\.ts$/u;

const modules = globSync('{src,test,scripts,examples}/**/*.ts', {
  cwd: root,
  exclude: (path) => path.includes('node_modules'),
}).filter((path) => !ownFile.test(path));

it('reads the modules it checks', () => {
  expect(modules.length).toBeGreaterThan(1000);
});

it('finds no vitest hook at a shared module top level', () => {
  expect(
    modules.filter((path) => topLevelHook.test(readFileSync(new URL(path, root), 'utf8'))),
  ).toEqual([]);
});
