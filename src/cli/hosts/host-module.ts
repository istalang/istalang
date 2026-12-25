/**
 * A host module (§17.3): a JavaScript module `ista run` binds externs from (program-hosts.ts). Its default
 * export implements the program's externs by key, against JSON, as every host does
 * (runtime/host/boundary/host-natives.ts `HostExterns`), so it is taken as it is: each function
 * takes the extern's arguments, in order, as JSON values, and gives its result. One for an extern
 * returning a future, which is live (proposal 8, Rule 9), may give a promise, which resolves the
 * future as it settles; one that rejects panics the run waiting on it.
 */

import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { HostExterns } from '../../runtime/host/boundary/host-natives.ts';

/** A host module loaded, its externs, or why it can't implement them: the user's to fix. */
type LoadedHostModule =
  | { readonly kind: 'loaded'; readonly externs: HostExterns }
  | { readonly kind: 'unfit'; readonly problem: string };

/**
 * Loads the host module at `path`, whose default export must be an object of functions. Whatever
 * its import throws is the module's own failing (a syntax error, a throw at its top level, an
 * import of its own that is missing), so it is reported as unfit, never as a toolchain bug.
 *
 * A host module may keep what it served in its top-level state, so a process running programs
 * again names each `instance` it loads: a URL of its own is a module of its own, whatever other
 * loads are in flight. Resetting a module registry instead is global: two loads overlapping share
 * one module.
 */
export async function loadHostModule(path: string, instance?: string): Promise<LoadedHostModule> {
  if (!existsSync(path)) {
    return { kind: 'unfit', problem: `no such file: ${path}` };
  }
  const url = pathToFileURL(path);
  if (instance !== undefined) {
    url.searchParams.set('instance', instance);
  }
  let loaded: unknown;
  try {
    loaded = await import(url.href);
  } catch (error) {
    return { kind: 'unfit', problem: `${path} failed to load: ${String(error)}` };
  }
  const given = (loaded as { readonly default?: unknown }).default;
  if (given === null || typeof given !== 'object') {
    return { kind: 'unfit', problem: `${path} has no default export of extern implementations.` };
  }
  const entries = Object.entries(given);
  const notFunction = entries.find(([, each]) => typeof each !== 'function');
  if (notFunction !== undefined) {
    return {
      kind: 'unfit',
      problem: `${path} exports '${notFunction[0]}', which isn't a function.`,
    };
  }
  return { kind: 'loaded', externs: given as HostExterns };
}
