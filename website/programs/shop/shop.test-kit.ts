/** The shop's modules, and programs built where its host runs them, as the tests of its host take them. */

import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { LiveProgram, LiveStart } from 'ista/live';
import { istaProcess } from '../../../test/built-modules.test-kit.ts';

export const shop = import.meta.dirname;

export type HostExterns = NonNullable<LiveStart['externs']>;

/** A module of the shop's, which is JavaScript a reader copies, as what these tests ask of it. */
export const module = <Exports>(name: string): Promise<Exports> => import(join(shop, name));

/** Builds the program at `entry` of the package at `cwd` to the module `out`. */
export function build(cwd: string, entry: string, out: string): void {
  mkdirSync(dirname(out), { recursive: true });
  const { code, err } = istaProcess(cwd, 'build', entry, '--out', out);
  if (code !== 0) {
    throw new Error(`${entry} doesn't build: ${err}`);
  }
}

/** The program built at `path`. */
export const built = async (path: string): Promise<LiveProgram> =>
  (await module<{ default: LiveProgram }>(path)).default;
