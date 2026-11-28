/**
 * The toolchain's version, as its npm manifest states it: what `ista --version` prints, what a
 * package's `ista` range is checked against (proposal 18), and what decides whether persisted
 * spellings may still change (test/golden/extern-keys.test.ts). It is fixed for the process, so it
 * is read once: the language server loads a project at every edit.
 */

import { readFileSync } from 'node:fs';

let version: string | undefined;

/** The toolchain's version, read on first use. */
export function toolchainVersion(): string {
  version ??= versionInManifest();
  return version;
}

/** The manifest sits two levels up from this module, in `src` and in `dist` alike. */
function versionInManifest(): string {
  return JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
}
