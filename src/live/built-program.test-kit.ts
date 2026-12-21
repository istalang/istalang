/**
 * A module `ista build` writes (codegen/build/built-module.ts), written inside the package and
 * loaded, for the benchmarks and the build's tests: what they run is the build (`dist/`), which Node
 * loads itself (vitest.config.ts), the module importing the runtime library as `istalang/live` from
 * inside the package, never a linked install's.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { distRoot } from '../../test/built-modules.test-kit.ts';
import { whenFileDone } from '../../test/teardowns.ts';
import { failureMessage } from '../foundation/language/failure-messages.ts';
import type { LiveProgram, LiveStart } from './program.ts';

/** The module `text` written into a folder under `dist/`, removed after the file's tests, and loaded. */
export async function builtProgram(text: string): Promise<LiveProgram> {
  const folder = mkdtempSync(fileURLToPath(new URL('bench-', distRoot())));
  whenFileDone(() => {
    rmSync(folder, { recursive: true, force: true });
  });
  const file = join(folder, 'program.mjs');
  writeFileSync(file, text);
  return ((await import(pathToFileURL(file).href)) as { readonly default: LiveProgram }).default;
}

/** How `main` of the module `text` ends with `externs`: its text when finished, else how it ended. */
export async function endedAs(text: string, externs: LiveStart['externs']): Promise<string> {
  const ended = await (await builtProgram(text)).start(externs === undefined ? {} : { externs });
  if (ended.kind === 'finished') {
    return ended.encoded?.text ?? 'unencoded';
  }
  return ended.kind === 'failed' ? `panicked: ${failureMessage(ended.failure)}` : ended.kind;
}
