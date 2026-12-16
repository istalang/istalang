/**
 * The one-way teardown rule (docs/reuse/testing.md), held mechanically: no module but a test file or
 * a setup file registers a vitest hook at its top level, since a module shared by a worker's files
 * is evaluated once, binding such a hook to the first file alone (test/teardowns.ts). And each queue
 * drains at its own boundary: a test's cleanups once it ends, in whichever file of the worker it
 * runs, which shows the setup's hooks bound to this file too; a file's only once the file ends.
 */

import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fileDone, whenFileDone, whenTestDone } from './teardowns.ts';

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

describe('a cleanup queued for the test running', () => {
  let ran = false;

  it('waits for the test to end', () => {
    whenTestDone(() => {
      ran = true;
    });
    expect(ran).toBe(false);
  });

  it('has run once it ended', () => {
    expect(ran).toBe(true);
  });
});

describe('a cleanup queued for the file running', () => {
  let ran = false;

  it('waits past the end of the test queuing it', () => {
    whenFileDone(() => {
      ran = true;
    });
    expect(ran).toBe(false);
  });

  it('runs once the file is done, when its queue drains', async () => {
    expect(ran).toBe(false);
    await fileDone();
    expect(ran).toBe(true);
  });
});
