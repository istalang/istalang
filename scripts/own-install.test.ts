/** A checkout's own install: which checkouts have one, and what a copied one names. */

import { existsSync, mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { removedProject, writtenProject } from '../src/project/project.test-kit.ts';
import { whenTestDone } from '../test/teardowns.ts';
import { copyInstall, ownsInstall, requireOwnInstall, thisCheckout } from './own-install.ts';

const manifest = JSON.stringify({ name: 'pkg', workspaces: ['examples'] });

/** An installed checkout with a worktree nested in it, as `.work/<task>` is, which has no install. */
function nestedCheckouts(): { readonly outer: string; readonly nested: string } {
  const outer = writtenProject({
    'package.json': manifest,
    'node_modules/dep/index.js': '',
    'node_modules/.vite/cached.js': '',
    'node_modules/.bin/tool': '',
    'examples/node_modules/react/index.js': '',
    '.work/task/package.json': manifest,
    '.work/task/examples/app.ts': '',
  });
  whenTestDone(() => removedProject(outer));
  // The links npm writes: relative, so each names the checkout its install is in.
  symlinkSync('..', join(outer, 'node_modules/pkg'));
  return { outer, nested: join(outer, '.work/task') };
}

it('holds of a checkout whose install names it, and of this one', () => {
  expect(ownsInstall(nestedCheckouts().outer)).toBe(true);
  expect(ownsInstall(thisCheckout)).toBe(true);
});

it('fails for a nested worktree, which resolves into the checkout around it', () => {
  const { nested } = nestedCheckouts();
  expect(ownsInstall(nested)).toBe(false);
  expect(() => requireOwnInstall(nested)).toThrow("run 'npm run own-install'");
});

it("fails for a link to another checkout's install, whose package is that checkout", () => {
  const { outer, nested } = nestedCheckouts();
  symlinkSync(join(outer, 'node_modules'), join(nested, 'node_modules'));
  expect(ownsInstall(nested)).toBe(false);
});

it("fails for an install whose package is another checkout's", () => {
  const { outer, nested } = nestedCheckouts();
  mkdirSync(join(nested, 'node_modules'));
  symlinkSync(outer, join(nested, 'node_modules/pkg'));
  expect(ownsInstall(nested)).toBe(false);
});

it('copies an install with its workspaces, the package then naming the copy', () => {
  const { outer, nested } = nestedCheckouts();
  copyInstall(outer, nested);
  expect(ownsInstall(nested)).toBe(true);
  expect(ownsInstall(outer)).toBe(true);
  for (const copied of [
    'node_modules/dep/index.js',
    'node_modules/.bin/tool',
    'examples/node_modules/react/index.js',
  ]) {
    expect(existsSync(join(nested, copied)), copied).toBe(true);
  }
  expect(existsSync(join(nested, 'node_modules/.vite')), "a tool's cache").toBe(false);
});
