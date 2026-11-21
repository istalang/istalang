/**
 * Fitting part by part (§8.1): a value whose type is built of other types fits where an instance of
 * the same construct is expected when each part fits as the construct's variance says, so
 * conversions compose inside types. Its own rule, apart from fitting's entry (index.ts), which
 * hands it the match it belongs to, so a part is fitted as any value is.
 */

import type { UnfoldingPairs } from '../../identity/unfolding-pairs.ts';
import {
  argumentVariances,
  childVariances,
  type FormVariance,
  parameterVariance,
  qualifierPairs,
  roleVariance,
} from '../../type/form-variance.ts';
import { functionShapeFits, resultFitOf } from '../../type/function-types.ts';
import type {
  AnonymousStructType,
  FunctionType,
  NominalType,
  TupleType,
  Type,
} from '../../type/index.ts';
import type { QualifierOrder } from '../../type/mark-orders.ts';
import { typeChildren } from '../../type/type-children.ts';
import type { Fitting } from './index.ts';

/** What relating two types part by part reads: the match it belongs to. */
export interface PartsRelation extends Pick<Fitting, 'varianceOf' | 'shapeOf' | 'awaitedOf'> {
  /** The pairs being related, so a recursive type's parts are related once. */
  readonly relating: UnfoldingPairs;
  /**
   * Whether `found` is `expected`, where a part must be the same type: invariant, or behind `&`.
   */
  readonly same: (expected: Type, found: Type) => boolean;
  /**
   * Whether `lower` is at or below `upper` by `order`, a function's mark or sendability: as they
   * are, or bounding the variable either is, where inference finds it.
   */
  readonly ordered: (order: QualifierOrder, lower: Type, upper: Type) => boolean;
  /** Whether a value of `found` fits where `expected` is, as the match fits any value. */
  readonly fits: (found: Type, expected: Type) => boolean;
  /** Whether `probe` holds, leaving nothing behind when it doesn't. */
  readonly attempt: (probe: () => boolean) => boolean;
}

/**
 * Whether `found` fits `expected` part by part (§8.1): instantiations of one declaration whose
 * arguments fit as its variance says, tuples of as many elements, a shape (or a nominal struct, as
 * its shape) into a shape of the same fields, or a function into a function type of its shape,
 * taking what it takes and giving what it gives, into a future's value where one is expected. A
 * recursive type is related as it unfolds, a pair met again holding, so relating one ends.
 */
export function fitsByParts(found: Type, expected: Type, relation: PartsRelation): boolean {
  return relation.relating.relate(found, expected, true, (value, place) => {
    if (value.kind === 'nominal' && place.kind === 'nominal') {
      return argumentsFit(value, place, relation);
    }
    if (value.kind === 'tuple' && place.kind === 'tuple') {
      return positionsFit(value, place, relation);
    }
    if (place.kind === 'anonymous') {
      const shape = value.kind === 'anonymous' ? value : relation.shapeOf(value);
      return (
        shape !== undefined && sameFieldNames(shape, place) && positionsFit(shape, place, relation)
      );
    }
    return (
      value.kind === 'function' &&
      place.kind === 'function' &&
      functionFitsByParts(value, place, relation)
    );
  });
}

/** Whether a value of `found` fits `expected`, both of one declaration, argument by argument. */
function argumentsFit(found: NominalType, expected: NominalType, relation: PartsRelation): boolean {
  return (
    found.entity.declaration === expected.entity.declaration &&
    argumentsFitAs(
      argumentVariances(found, relation),
      found.arguments,
      expected.arguments,
      relation,
    )
  );
}

/**
 * Whether the type arguments `found` fit `expected`, given to one declaration or trait relating
 * them at each position as `variances` says (../../type/form-variance.ts).
 */
export function argumentsFitAs(
  variances: readonly FormVariance[],
  found: readonly Type[],
  expected: readonly Type[],
  relation: PartsRelation,
): boolean {
  return (
    found.length === expected.length &&
    found.every((argument, index) => {
      const other = expected[index];
      return other !== undefined && fitsAs(variances[index], argument, other, relation);
    })
  );
}

/** Whether `found` fits `expected` where a parameter of `variance` stands (§8.1). */
function fitsAs(
  variance: FormVariance | undefined,
  found: Type,
  expected: Type,
  relation: PartsRelation,
): boolean {
  switch (variance?.kind) {
    case 'covariant':
      return relation.fits(found, expected);
    case 'contravariant':
      return relation.fits(expected, found);
    default:
      return relation.same(expected, found);
  }
}

/**
 * Whether a tuple or shape `found` fits `expected`, of its form, position by position as the
 * per-form table relates them (../../type/form-variance.ts).
 */
function positionsFit(
  found: TupleType | AnonymousStructType,
  expected: TupleType | AnonymousStructType,
  relation: PartsRelation,
): boolean {
  return argumentsFitAs(
    childVariances(expected),
    typeChildren(found),
    typeChildren(expected),
    relation,
  );
}

/** Whether two shapes have fields of the same names, in name order. */
function sameFieldNames(found: AnonymousStructType, expected: AnonymousStructType): boolean {
  return (
    found.fields.length === expected.fields.length &&
    found.fields.every((field, index) => field.name === expected.fields[index]?.name)
  );
}

/**
 * Whether a function of type `found` fits where `expected` is, part by part, each position as the
 * per-form table relates it (`parameterVariance`): taking what `expected` takes, a `&` exactly, and
 * giving what it gives, into the value of a future expected of it too (§6.4), its mark and
 * sendability at or below `expected`'s by their orders (`qualifierPairs`). A function ending in a
 * pack converts none of its parts, but for its kind.
 */
function functionFitsByParts(
  found: FunctionType,
  expected: FunctionType,
  relation: PartsRelation,
): boolean {
  // The error type fits either way: a mistake reported already.
  const qualifiersFit = qualifierPairs(expected, found).every(
    ({ order, declared, given }) =>
      given.kind === 'error' ||
      declared.kind === 'error' ||
      relation.ordered(order, given, declared),
  );
  // A pack takes no conversion of its own: the parameters it stands for are only known per call.
  const converting = expected.pack === undefined && found.pack === undefined;
  const parts = converting ? relation : { ...relation, fits: relation.same };
  const { fits, attempt } = relation;
  return (
    qualifiersFit &&
    functionShapeFits(
      expected,
      found,
      (taken, given, byReference) => fitsAs(parameterVariance(byReference), given, taken, parts),
      (gives, given) =>
        converting
          ? resultFitOf(
              given,
              gives,
              (value, place) => attempt(() => fits(value, place)),
              relation,
            ) !== undefined
          : fitsAs(roleVariance('result'), given, gives, parts),
    )
  );
}
