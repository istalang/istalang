/**
 * A module's identity: the URL of its source, under any scheme a loader chooses. It is branded and
 * made only from a parsed URL, so a file path can't stand in for one, and two paths naming one
 * module yield one id, which is how loading follows cycles once (program.ts).
 */

import { stdScheme } from '../../foundation/language/well-known/index.ts';

declare const isModuleUrl: unique symbol;

/** A module's identity: the URL of its source, such as `file:///app/purchase/approve.ista`. */
export type ModuleId = string & { readonly [isModuleUrl]: true };

/** The id of the module whose source is at `url`. */
export function moduleIdOf(url: URL): ModuleId {
  return url.href as ModuleId;
}

/** The id of the std module `name` (§19.2), `std:<name>`. */
export function stdModuleIdOf(name: string): ModuleId {
  return moduleIdOf(new URL(`${stdScheme}:${name}`));
}

/** The name carried by a shipped module's id, or undefined for any other module. */
export function stdNameOf(id: ModuleId): string | undefined {
  const prefix = `${stdScheme}:`;
  return id.startsWith(prefix) ? id.slice(prefix.length) : undefined;
}
