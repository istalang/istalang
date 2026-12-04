/**
 * `any` types: a value of any type meeting traits (§8.3), a shape's or struct type's included.
 */

import type { NodeOf } from '../tree/node.ts';
import type { OperatorForm, TypeNode } from './index.ts';

/**
 * `any(X)`, `any(A & B)`, or bare `any A & B`: a value of any type meeting what its operands ask
 * (§8.3): traits, and the traits shapes and struct types convert to. A bare one keeps every
 * `&`-joined name after it, since only resolution tells a type from the rest: the grouping
 * function (checker/types/written/) splits it at the first type, so `any X & T` means
 * `any(X) & T`, its `?` applying to the whole.
 */
export interface AnyType extends NodeOf<'AnyType'> {
  readonly form: OperatorForm;
  readonly operands: readonly TypeNode[];
}

/**
 * How many of each bare `any`'s names the `any` takes, the rest meeting it, where resolution
 * told: what the checker hands the formatter (compiler/compile).
 */
export type AnyGroupings = ReadonlyMap<AnyType, number>;
