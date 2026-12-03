/** A match's rows prepared for the exhaustiveness search: its shapes laid out once, before any question is asked. */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import {
  type ArrayShape,
  anyShape,
  eitherOf,
  isNothing,
  type LaidOutShape,
  nothingShape,
  type Shape,
} from './shape-forms.ts';
import { lengthKey } from './shape-keys.ts';

/**
 * The length from which arrays are one constructor in an analysis of `shapes`: past every
 * length a pattern fixes, and long enough to hold the longest prefix and the longest suffix side by
 * side.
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
