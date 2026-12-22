/** The shop's modules, and programs built where its host runs them, as the tests of its host take them. */

import { execFile } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { LiveProgram, LiveStart } from 'istalang/live';
import type { Runtime } from 'istalang/runtime';
import type { InstanceStore } from 'istalang/store';

export const shop = import.meta.dirname;
const ista = fileURLToPath(new URL('../../../dist/cli/main.js', import.meta.url));

export type HostExterns = NonNullable<LiveStart['externs']>;

/** A module of the shop's, which is JavaScript a reader copies, as what these tests ask of it. */
export const module = <Exports>(name: string): Promise<Exports> => import(join(shop, name));

/** Builds the program at `entry` of the package at `cwd` to the shop's `builds/<name>.mjs`. */
export async function build(cwd: string, entry: string, name: string): Promise<void> {
  const out = join(shop, 'builds', `${name}.mjs`);
  mkdirSync(dirname(out), { recursive: true });
  await promisify(execFile)(process.execPath, [ista, 'build', entry, '--out', out], { cwd });
}

/** The program built at `path`. */
export const built = async (path: string): Promise<LiveProgram> =>
  (await module<{ default: LiveProgram }>(path)).default;

/** The host's methods its tests call. */
interface Host {
  readonly begin: (name: string, start: string, given?: readonly unknown[]) => Promise<void>;
  readonly call: (name: string, start: string, given?: readonly unknown[]) => Promise<unknown>;
  readonly resume: () => void;
  readonly where: Runtime['inspect'];
}

export interface HostModule {
  // biome-ignore lint/style/useNamingConvention: a class.
  readonly Host: new (options: {
    readonly programs: readonly object[];
    readonly externs: HostExterns;
    readonly store: InstanceStore;
    readonly report: Record<'logs' | 'frozen' | 'failed', (...said: unknown[]) => void>;
  }) => Host;
}
