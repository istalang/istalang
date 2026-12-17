/**
 * The shape of a module's overload sets, apart from what computes them
 * (constructs/declarations/functions/declared-overloads.ts), so the context can name it.
 */

import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type { StaticOwner } from '../types/written/names/static-owners.ts';

/** Functions by name, each list in source order. */
export type FunctionsByName = ReadonlyMap<string, readonly FunctionDeclaration[]>;

/** A module's overload sets: its top-level functions, and its statics by the type they are on. */
export interface DeclaredOverloadSets {
  readonly topLevel: FunctionsByName;
  readonly statics: ReadonlyMap<StaticOwner, FunctionsByName>;
}
