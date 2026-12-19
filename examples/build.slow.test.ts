/**
 * The examples package built as `npm run build` builds it: every preparation run, then every page
 * bundled, over the real examples rather than a fixture (hosting.slow.test.ts holds the conventions
 * themselves). A page that fails to bundle, or a preparation that fails, fails here.
 *
 * It builds a copy of the package in the OS tmpdir, so its preparations write into the copy's `build/`
 * folders, which other slow tests (an example's own, preparing what it tests) write in the package
 * itself at the same time. The copy keeps the checkout's layout: beside it, the root's `tsconfig.json`
 * the package's extends, and a link to the root's `node_modules`, so its imports and the `ista` its
 * scripts run resolve as the package's do. Placed under `node_modules` instead, the copy would
 * resolve without a link, but Node strips no types there, and a preparation is a `.ts` script.
 */

import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { build } from 'vite';
import { afterAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../test/timeouts.ts';
import { buildFolder, examplePages, runPreparations } from './examples.ts';
import { examplesConfig } from './vite.config.ts';

const examples = import.meta.dirname;

/**
 * What a copy of the package leaves out: what is installed or built (an example's own `build/`, not
 * a source folder of that name below it), and hidden files.
 */
const copied = (path: string) => {
  const name = basename(path);
  const built = name === buildFolder || (name === 'build' && dirname(dirname(path)) === examples);
  return !(built || name === 'node_modules' || name.startsWith('.'));
};
const checkout = join(examples, '..');
const copyRoot = mkdtempSync(join(tmpdir(), 'examples-build-'));
const copy = join(copyRoot, 'examples');

afterAll(() => {
  rmSync(copyRoot, { recursive: true, force: true });
});

describe('the examples package', () => {
  it('prepares and builds every page', { timeout: longTestTimeout }, async () => {
    for (const entry of readdirSync(examples).filter(copied)) {
      cpSync(join(examples, entry), join(copy, entry), { recursive: true, filter: copied });
    }
    cpSync(join(checkout, 'tsconfig.json'), join(copyRoot, 'tsconfig.json'));
    // The workspace installs every package at the checkout's root.
    symlinkSync(join(checkout, 'node_modules'), join(copyRoot, 'node_modules'));
    runPreparations(copy);
    await build({ ...examplesConfig(copy), configFile: false, logLevel: 'silent' });
    const pages = examplePages(copy);
    expect(pages.map(({ folder }) => folder)).toEqual(['FormBuilder', 'hosted-app']);
    const landing = readFileSync(join(copy, buildFolder, 'index.html'), 'utf8');
    for (const { folder } of pages) {
      expect(existsSync(join(copy, buildFolder, folder, 'index.html'))).toBe(true);
      expect(landing).toContain(`href="/${folder}/"`);
    }
  });
});
