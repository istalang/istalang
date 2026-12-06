/**
 * A std module (§19.2) as the toolchain ships it: its name, its `.ista` source, and the natives of
 * its externs. A module's natives are built from keys bound to its name, so the name is spelled
 * once, where the module is listed (std-modules.ts), and a natives table can't key an extern or a
 * type under another module's name, or spell a static function apart from `staticName`.
 */

import { type NativeKeys, nativeKeysOf } from '../definition/keys/native-keys.ts';
import type { Natives } from '../runtime/natives/index.ts';

export interface StdModule {
  readonly name: string;
  readonly source: string;
  readonly natives: Natives;
}

/** The natives of a std module's externs, built from its keys. */
export type ModuleNatives = (keys: NativeKeys) => Natives;

/** Std module `name` with its `source`, and the natives `natives` builds from its keys. */
export function stdModule(name: string, source: string, natives?: ModuleNatives): StdModule {
  return { name, source, natives: natives?.(nativeKeysOf(name)) ?? {} };
}
