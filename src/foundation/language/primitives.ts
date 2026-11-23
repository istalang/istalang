/**
 * The language's built-in types (§4.1): declared in their standard home modules, and
 * spelled the same way by the compiler, by the Definition it produces and by extern keys.
 */

import type { LanguageModule } from './well-known/index.ts';

// biome-ignore-start lint/style/useNamingConvention: the keys are language type names.
export const primitiveHomes = {
  Int: 'math',
  Float: 'math',
  Bool: 'prelude',
  String: 'strings',
  Unit: 'prelude',
  Never: 'prelude',
  None: 'prelude',
} as const satisfies Record<string, LanguageModule>;
// biome-ignore-end lint/style/useNamingConvention: the keys are language type names.

export type PrimitiveName = keyof typeof primitiveHomes;

export const primitiveNames = Object.keys(primitiveHomes) as readonly PrimitiveName[];

export function isPrimitiveName(name: string): name is PrimitiveName {
  return Object.hasOwn(primitiveHomes, name);
}

/**
 * The primitive `name` spelled before type names were all PascalCase (`int`), so a name left over
 * from then is reported with the one it became; undefined for any other name.
 */
export function primitiveOnceSpelled(name: string): PrimitiveName | undefined {
  return primitiveNames.find((primitive) => primitive.toLowerCase() === name);
}
