/**
 * The toolchain's version, as its npm manifest states it: what `ista --version` prints, what a
 * package's `ista` range is checked against (proposal 18), and what decides whether persisted
 * spellings may still change (test/golden/extern-keys.test.ts). It is fixed for the process, so it
 * is read once: the language server loads a project at every edit.
 */

import { readFileSync } from 'node:fs';
import { toolchainFile } from './toolchain-files.ts';

let version: string | undefined;

/** The toolchain's version, read on first use. */
export function toolchainVersion(): string {
  version ??= versionInManifest();
  return version;
}

function versionInManifest(): string {
  return JSON.parse(readFileSync(toolchainFile('package.json'), 'utf8')).version;
}
