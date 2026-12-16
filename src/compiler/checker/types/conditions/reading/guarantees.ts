/**
 * What a condition guarantees of its subject (types/type/conditions/conditions.ts), read without
 * building one: the questions every reader asks, below the algebra, so what reads a declared bound
 * there asks the same answers its constructor (../condition/index.ts) folds.
 */

import { sameNormalForm, sameTraitBound } from '../../identity/identity.ts';
import {
  type Alternative,
  type Condition,
  type Conjunction,
  emptyConjunction,
  type Shape,
  type ShapeEntry,
} from '../../type/conditions/conditions.ts';
import type { Type } from '../../type/index.ts';
import { distributedOf } from './distributed.ts';
import { conditionsNestedIn, conditionsWithin } from './entry-rows.ts';

/**
 * What every subject meeting `condition` meets under each alternative alike. A shape is kept for a
 * single alternative only: the fields several shapes guarantee together is no shape's spelling.
 */
export function guaranteedBy(condition: Condition): Conjunction {
  const [first, ...others] = distributedOf(condition);
  if (first === undefined) {
    return emptyConjunction;
  }
  if (others.length === 0) {
    return first;
  }
  const shared = (pick: (each: Conjunction) => Type | undefined) => {
    const type = pick(first);
    return type !== undefined &&
      others.every((each) => {
        const other = pick(each);
        return other !== undefined && sameNormalForm(other, type);
      })
      ? type
      : undefined;
  };
  return {
    memberOf: shared((each) => each.memberOf),
    within: shared((each) => each.within),
    exactly: shared((each) => each.exactly),
    traits: first.traits.filter((trait) =>
      others.every((each) => each.traits.some((other) => sameTraitBound(other, trait))),
    ),
    variables: [],
  };
}

/** The union every subject meeting `condition` is one member of; undefined where none is asked. */
export function memberUnionOf(condition: Condition): Type | undefined {
  return guaranteedBy(condition).memberOf;
}

/**
 * Whether a subject meeting `condition` may be a union, which a type `match` distributes (§4.6):
 * not one member of a union, and not a struct a shape asks for.
 */
export function admitsUnion(condition: Condition): boolean {
  const { memberOf, shape } = guaranteedBy(condition);
  return memberOf === undefined && shape === undefined;
}

/**
 * `shape`'s entry for `field`: its own; for any field of a mistaken shape (`isMistaken`), its `[_]`,
 * since it establishes every field; else undefined.
 */
export function shapeEntryOf(shape: Shape, field: string): ShapeEntry | undefined {
  const named = shape.entries.find((entry) => entry.field === field);
  return named !== undefined || shape.others === undefined || !isMistaken(shape)
    ? named
    : { field, condition: shape.others };
}

/**
 * The type whose values are every subject meeting `conjunction`: the type it must be, else the type
 * it is within (Rule 3), so what holds of that type's values holds of the subject; else undefined.
 */
export function holdingTypeOf({ exactly, within }: Conjunction): Type | undefined {
  return exactly ?? within;
}

/**
 * Whether `shape`'s other fields are of the error type, a mistake reported (`[_]: Undeclared`, or a
 * bound needing itself): it then establishes every field, each the error type, which says nothing
 * more.
 */
export function isMistaken(shape: Shape): boolean {
  if (shape.others === undefined) {
    return false;
  }
  return holdingTypeOf(guaranteedBy(shape.others))?.kind === 'error';
}

/** Every type `condition` names, at any depth: its relations' types and its traits' arguments. */
export function typesNamedBy(condition: Condition): readonly Type[] {
  return conditionsWithin(condition).flatMap(({ alternatives }) =>
    alternatives.flatMap(ownTypesOf),
  );
}

/** Every type `alternative` names, at any depth, as `typesNamedBy` reads a condition's. */
export function typesNamedIn(alternative: Alternative): readonly Type[] {
  return [...ownTypesOf(alternative), ...conditionsNestedIn(alternative).flatMap(typesNamedBy)];
}

/** The types `alternative` names itself: its relations' types and its traits' arguments. */
function ownTypesOf(alternative: Alternative): readonly Type[] {
  return 'rest' in alternative
    ? [alternative.exactly]
    : [
        ...[alternative.memberOf, alternative.within, alternative.exactly].filter(
          (type) => type !== undefined,
        ),
        ...alternative.traits.flatMap((trait) => trait.arguments),
      ];
}

/** Whether a subject meets `conjunction` by witnesses: a trait's, or a shape's fields'. */
export function asksWitnesses({ traits, shape }: Conjunction): boolean {
  return traits.length > 0 || shape !== undefined;
}

/**
 * The type every subject meeting `conjunction` is below by its relations: the type it must be, else
 * the union it is one member of, else the type it is within; undefined where none.
 */
export function relationBoundOf({ exactly, memberOf, within }: Conjunction): Type | undefined {
  return exactly ?? memberOf ?? within;
}

/** `relationBoundOf` what every alternative of `condition` guarantees alike. */
export function typeBoundOf(condition: Condition): Type | undefined {
  return relationBoundOf(guaranteedBy(condition));
}

/**
 * The type every subject meeting `condition` is below: its relations' (`typeBoundOf`), else an
 * `any` of its traits; undefined where none.
 */
export function upperBoundOf(condition: Condition): Type | undefined {
  const { traits } = guaranteedBy(condition);
  return (
    typeBoundOf(condition) ??
    (traits.length === 0 ? undefined : { kind: 'any', traitBounds: traits })
  );
}
