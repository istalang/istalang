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

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';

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

/** The key of an array constructor: its item count, or that count and longer when `orMore`. */
interface LengthKey {
  readonly length: number;
  readonly orMore: boolean;
}

/** Tells constructors of one type apart: a named constructor, or an array length. */
export type ConstructorKey = NamedKey | LengthKey;

/** The key of a constructor no length is: a name, or a literal's value (`LiteralKey`). */
export type NamedKey = string | LiteralKey;

/** The key of a literal's one constructor: its value, compared as a value is. */
export interface LiteralKey {
  readonly literal: string | bigint | boolean;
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
interface ArrayShape {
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

/** The key of the constructor of arrays of `length` items, or `length` and more when `orMore`. */
export function lengthKey(length: number, orMore = false): LengthKey {
  return { length, orMore };
}

/** Whether two constructor keys name the same constructor. */
export function sameConstructorKey(left: ConstructorKey, right: ConstructorKey): boolean {
  if (typeof left === 'string' || typeof right === 'string') {
    return left === right;
  }
  if ('literal' in left || 'literal' in right) {
    return 'literal' in left && 'literal' in right && left.literal === right.literal;
  }
  return left.length === right.length && left.orMore === right.orMore;
}

/** One constructor of a type, with its arguments' types. */
export interface ConstructorOf<T, Key extends ConstructorKey = NamedKey> {
  readonly key: Key;
  readonly arguments: readonly T[];
}

/**
 * The constructors of a type; for an array type, its item type, since its constructors are lengths;
 * undefined when no finite set of them makes up its values.
 */
export type Signature<T> = (
  type: T,
) => readonly ConstructorOf<T>[] | { readonly items: T } | undefined;

/**
 * The length from which arrays are one constructor in an analysis of `shapes`: past every length a
 * pattern fixes, and long enough to hold the longest prefix and the longest suffix side by side.
 */
function longArrays(shapes: readonly Shape[]): number {
  const extents = shapes.flatMap(arrayExtents);
  const most = (of: (extent: ArrayShape) => number) => Math.max(0, ...extents.map(of));
  const fixed = most(({ prefix, suffix }) => prefix.length + suffix.length);
  return Math.max(
    fixed + 1,
    most(({ prefix }) => prefix.length) + most(({ suffix }) => suffix.length),
  );
}

/** The array shapes in `shape`, at any depth. */
function arrayExtents(shape: Shape): readonly ArrayShape[] {
  switch (shape.kind) {
    case 'any':
    case 'guard':
      return [];
    case 'constructor':
      return shape.arguments.flatMap(arrayExtents);
    case 'or':
      return shape.alternatives.flatMap(arrayExtents);
    case 'array':
      return [shape, ...[...shape.prefix, ...shape.suffix].flatMap(arrayExtents)];
    default: {
      const unhandled: never = shape;
      return unhandled;
    }
  }
}

interface PreparedRows {
  readonly longer: number;
  readonly reaching: (shape: Shape) => LaidOutShape;
  readonly covering: (shape: Shape) => LaidOutShape;
  readonly outside: (shape: Shape) => LaidOutShape;
}

/** Prepared rows share one threshold: the same length denotes the same constructor for every case. */
export function preparedRows(shapes: readonly Shape[]): PreparedRows {
  const longer = longArrays(shapes);
  return {
    longer,
    reaching: (shape: Shape) => prepareRow(shape, longer, reaching),
    covering: (shape: Shape) => prepareRow(shape, longer, covering),
    outside: (shape: Shape) => prepareRow(shape, longer, outsideSpace),
  };
}

interface RowPolicy {
  readonly guard: () => LaidOutShape;
  readonly alternatives: (parts: readonly LaidOutShape[]) => LaidOutShape;
  readonly emptyProduct: (parts: readonly LaidOutShape[]) => boolean;
}

const reaching: RowPolicy = {
  guard: () => anyShape,
  alternatives: eitherOf,
  emptyProduct: () => false,
};
const covering: RowPolicy = {
  ...reaching,
  guard: () => nothingShape,
  emptyProduct: (parts) => parts.some(isNothing),
};
const outsideSpace: RowPolicy = {
  ...reaching,
  guard: () => unreachable('The outside space contains only unguarded shapes.'),
  alternatives: (alternatives) => ({ kind: 'or', alternatives }),
};

/**
 * A row at the common array threshold. A guard can be reached, but covers no value. Outside
 * rows already describe the excluded space and keep their supplied constructor alternatives.
 */
function prepareRow(shape: Shape, longer: number, policy: RowPolicy): LaidOutShape {
  const child = (each: Shape) => prepareRow(each, longer, policy);
  switch (shape.kind) {
    case 'any':
      return shape;
    case 'guard':
      return policy.guard();
    case 'or':
      return policy.alternatives(shape.alternatives.map(child));
    case 'constructor': {
      const parts = shape.arguments.map(child);
      return policy.emptyProduct(parts) ? nothingShape : { ...shape, arguments: parts };
    }
    case 'array': {
      const prefix = shape.prefix.map(child);
      const suffix = shape.suffix.map(child);
      if (policy.emptyProduct(prefix) || policy.emptyProduct(suffix)) {
        return nothingShape;
      }
      const fixed = prefix.length + suffix.length;
      const atLength = (length: number, orMore = false): LaidOutShape => ({
        kind: 'constructor',
        key: lengthKey(length, orMore),
        arguments: [
          ...prefix,
          ...Array.from({ length: length - fixed }, () => anyShape),
          ...suffix,
        ],
      });
      return shape.hasRest
        ? {
            kind: 'or',
            alternatives: [
              ...Array.from({ length: longer - fixed }, (_, i) => atLength(fixed + i)),
              atLength(longer, true),
            ],
          }
        : atLength(fixed);
    }
    default: {
      const unhandled: never = shape;
      return unhandled;
    }
  }
}
