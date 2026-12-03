/**
 * `any` types: a value of any type meeting traits (§8.3).
 */

import type { NodeOf } from '../tree/node.ts';
import type { OperatorForm, TypeNode } from './index.ts';

/**
 * `any(X)`, `any(A & B)`, or bare `any A & B`: a value of any type conforming to the traits (§8.3).
 * A bare one keeps every `&`-joined name after it, traits or not, since only resolution tells
 * them apart: the grouping function (checker/types/written/) splits it at the first that isn't a
 * trait, so `any X & T` means `any(X) & T`, its `?` applying to the whole.
 */
export interface AnyType extends NodeOf<'AnyType'> {
  readonly form: OperatorForm;
  readonly traits: readonly TypeNode[];
}

/**
 * How many of each bare `any`'s names the `any` takes, the rest meeting it, where resolution
 * told: what the checker hands the formatter (compiler/compile).
 */
export type AnyGroupings = ReadonlyMap<AnyType, number>;
