/**
 * The shapes patterns are read as for exhaustiveness (§11.3): anything, a guard, a constructor of
 * shapes keyed by name, literal or array length, alternatives, an array; and the constructors of a
 * type they are matched against (`Signature`).
 *
 * - A part that acts as a guard (a comparison other than `==`, a range) is a shape of its own, at
 *   any depth: it may take any value, so a case holding it is reached as if it took anything, and
 *   it surely takes none, so the case covers what its alternatives without one take
 *   (`preparedRows`).
 */

import type { ConstructorKey, NamedKey } from './shape-keys.ts';

/** A pattern as written, before array patterns are laid out as length constructors. */
export type Shape =
  | AnyShape
  | GuardShape
  | ConstructorShape<Shape, NamedKey>
  | OrShape<Shape>
  | ArrayShape;

/** A row pattern once guards and array lengths have been interpreted for the matrix. */
export type LaidOutShape =
  | AnyShape
  | ConstructorShape<LaidOutShape, ConstructorKey>
  | OrShape<LaidOutShape>;

/**
 * A missing-value witness: anything, a constructor of witnesses, or a value of a type with no
 * finite set of constructors that is none of the `listed` ones the cases name (`OtherShape`).
 */
export type WitnessShape = AnyShape | ConstructorShape<WitnessShape, ConstructorKey> | OtherShape;

/** A value of an open type that no case names by its constructor, the ones they do `listed`. */
interface OtherShape {
  readonly kind: 'other';
  readonly listed: readonly ConstructorKey[];
}

export interface AnyShape {
  readonly kind: 'any';
}

/** A part acting as a guard (the banner). */
interface GuardShape {
  readonly kind: 'guard';
}

/** A value built by one constructor, with a shape for each of its arguments. */
export interface ConstructorShape<Child = Shape, Key extends ConstructorKey = NamedKey> {
  readonly kind: 'constructor';
  readonly key: Key;
  readonly arguments: readonly Child[];
}

/** A value any of `alternatives` matches. */
export interface OrShape<Child = Shape> {
  readonly kind: 'or';
  readonly alternatives: readonly Child[];
}

/** An array: its first and last items, and whether a rest between them takes any number. */
export interface ArrayShape {
  readonly kind: 'array';
  readonly prefix: readonly Shape[];
  readonly suffix: readonly Shape[];
  readonly hasRest: boolean;
}

export const anyShape: AnyShape = { kind: 'any' };

export const guardShape: Shape = { kind: 'guard' };

/** The shape matching no value: of a pattern its part's type rules out (§11.3). */
export const nothingShape: OrShape<never> = { kind: 'or', alternatives: [] };

/** Whether `shape` matches no value: `nothingShape`, the one form `eitherOf` builds of it. */
export function isNothing(shape: Shape | LaidOutShape): boolean {
  return shape.kind === 'or' && shape.alternatives.length === 0;
}

/** One of `shapes`, those matching no value left out: `nothingShape` for none. */
export function eitherOf<T extends Shape | LaidOutShape>(shapes: readonly T[]): T | OrShape<T> {
  const alternatives = shapes.filter((shape) => !isNothing(shape));
  const [only] = alternatives;
  return alternatives.length === 1 && only !== undefined ? only : { kind: 'or', alternatives };
}
