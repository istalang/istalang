/**
 * A module `ista build` writes (codegen/build/built-module.ts), written inside the package and
 * loaded, for the benchmarks: what they time is the build (`dist/`), which Node loads itself
 * (vitest.config.ts), the module importing the runtime library as `istalang/live` from inside the
 * package.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll } from 'vitest';
import { distRoot } from '../../test/built-modules.test-kit.ts';
import type { LiveProgram } from './program.ts';

/** The module `text` written into a folder under `dist/`, removed after the file's tests, and loaded. */
export async function builtProgram(text: string): Promise<LiveProgram> {
  const folder = mkdtempSync(fileURLToPath(new URL('bench-', distRoot)));
  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });
  const file = join(folder, 'program.mjs');
  writeFileSync(file, text);
  return ((await import(pathToFileURL(file).href)) as { readonly default: LiveProgram }).default;
}
