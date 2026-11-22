/**
 * The shapes patterns are read as for exhaustiveness (§11.3): anything, a guard, a constructor of
 * shapes keyed by name, literal or array length, alternatives, an array; and the constructors of a
 * type they are matched against (`Signature`).
 *
 * - A part that acts as a guard (a comparison other than `==`, a range) is a shape of its own, at
 *   any depth: it may take any value, so a case holding it is reached as if it took anything, and
 *   it surely takes none, so the case covers what its alternatives without one take
 *   (`reachingOf`, `coveringOf`).
 */

/** A pattern as written, before array patterns are laid out as length constructors. */
export type Shape =
  | AnyShape
  | GuardShape
  | ConstructorShape<Shape, NamedKey>
  | OrShape<Shape>
  | ArrayShape;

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
export interface ArrayShape {
  readonly kind: 'array';
  readonly prefix: readonly Shape[];
  readonly suffix: readonly Shape[];
  readonly hasRest: boolean;
}

export const anyShape: AnyShape = { kind: 'any' };

export const guardShape: Shape = { kind: 'guard' };

/** The shape matching no value: of a pattern its part's type rules out (§11.3). */
export const nothingShape: Shape = { kind: 'or', alternatives: [] };

/** Whether `shape` matches no value: `nothingShape`, the one form of it. */
export function isNothing(shape: Shape): boolean {
  return shape.kind === 'or' && shape.alternatives.length === 0;
}

/** One of `shapes`, those matching no value left out: `nothingShape` for none. */
export function eitherOf(shapes: readonly Shape[]): Shape {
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

/** What may reach `shape`: a guard in it taking anything (the banner). */
export function reachingOf(shape: Shape): Shape {
  switch (shape.kind) {
    case 'any':
    case 'guard':
      return anyShape;
    case 'constructor':
      return { ...shape, arguments: shape.arguments.map(reachingOf) };
    case 'or':
      return { kind: 'or', alternatives: shape.alternatives.map(reachingOf) };
    case 'array':
      return {
        ...shape,
        prefix: shape.prefix.map(reachingOf),
        suffix: shape.suffix.map(reachingOf),
      };
    default: {
      const unhandled: never = shape;
      return unhandled;
    }
  }
}

/**
 * What `shape` surely takes: an `or` its alternatives that do, a constructor or array nothing where
 * one of its parts takes nothing (the banner).
 */
export function coveringOf(shape: Shape): Shape {
  switch (shape.kind) {
    case 'any':
      return shape;
    case 'guard':
      return nothingShape;
    case 'constructor': {
      const parts = shape.arguments.map(coveringOf);
      return parts.some(isNothing) ? nothingShape : { ...shape, arguments: parts };
    }
    case 'or':
      return eitherOf(shape.alternatives.map(coveringOf));
    case 'array': {
      const [prefix, suffix] = [shape.prefix.map(coveringOf), shape.suffix.map(coveringOf)];
      return [...prefix, ...suffix].some(isNothing) ? nothingShape : { ...shape, prefix, suffix };
    }
    default: {
      const unhandled: never = shape;
      return unhandled;
    }
  }
}

/** Whether `shape` holds a guard, at any depth. */
export function holdsGuard(shape: Shape): boolean {
  switch (shape.kind) {
    case 'any':
      return false;
    case 'guard':
      return true;
    case 'constructor':
      return shape.arguments.some(holdsGuard);
    case 'or':
      return shape.alternatives.some(holdsGuard);
    case 'array':
      return [...shape.prefix, ...shape.suffix].some(holdsGuard);
    default: {
      const unhandled: never = shape;
      return unhandled;
    }
  }
}
