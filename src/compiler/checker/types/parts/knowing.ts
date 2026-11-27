/**
 * Whether a type is known enough to decide: reduced, instantiated, laid out. A question about the
 * program's progress, not a walk, so it sits apart from type-parts.ts, whose walks it reads.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import { isComputed, isOpaque } from '../type/computed-types.ts';
import type { Type } from '../type/index.ts';
import { typeChildren } from '../type/type-children.ts';
import { computedTypesIn, openKeysIn } from './type-parts.ts';

/** Whether `type` holds no type that isn't known yet: no type parameter, nothing computed. */
export function isKnown(type: Type): boolean {
  return openKeysIn(type).length === 0 && computedTypesIn(type).length === 0;
}

/**
 * Whether `type` stands for what the types not known yet it holds make it, and so tells nothing
 * until they are: a type computed from one, or a meet or a difference over one, which the algebra
 * reduces once it is (`T - None` at `T = Int` is `Int`, `T & Int` at `T = 1 | 2` is `1 | 2`).
 */
export function reducesOnceKnown(type: Type): boolean {
  return (
    isComputed(type) || ((type.kind === 'meet' || type.kind === 'difference') && !isKnown(type))
  );
}

/**
 * Whether only an instantiation decides which type `type` is, and so the witnesses it meets traits
 * with and the type `match` case it takes: a type not known yet, or one it reduces
 * (`reducesOnceKnown`).
 */
export function awaitsInstantiation(type: Type): boolean {
  return isOpaque(type) || reducesOnceKnown(type);
}

/**
 * Whether every instantiation lays `type` out as its differences dropped say: not where a meet, a
 * difference or a computed type holds a type not known yet, which an instantiation reduces to a
 * type laid out its own way, so `T - None` is laid out as `Int` at `T = Int?`, not as `T` is, and
 * `S[K]` as `Int` or `String`.
 */
export function layoutDecided(type: Type): boolean {
  if (openKeysIn(type).length === 0) {
    return true;
  }
  if (reducesOnceKnown(type)) {
    return false;
  }
  return memo(decidedLayouts, type, () => typeChildren(type).every(layoutDecided));
}

/** Whether each type's layout is decided already (`layoutDecided`). */
const decidedLayouts = new WeakMap<Type, boolean>();
