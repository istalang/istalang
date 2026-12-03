/**
 * Fitting part by part (§8.1): a value whose type is built of other types fits where an instance of
 * the same construct is expected when each part fits as the construct's variance says, so
 * conversions compose inside types. Its own rule, apart from fitting's entry (index.ts), which
 * hands it the match it belongs to, so a part is fitted as any value is.
 */

import type { UnfoldingPairs } from '../../identity/unfolding-pairs.ts';
import { resultFitOf } from '../../type/functions/futures.ts';
import type { FunctionType, Type } from '../../type/index.ts';
import type { QualifierOrder } from '../../type/mark-orders.ts';
import type { Fitting } from './index.ts';
import { matchFunctionParts, pairedFitParts, type TypePair } from './paired-parts.ts';

/** What relating two types part by part reads: the match it belongs to. */
export interface PartsRelation
  extends Pick<Fitting, 'varianceOf' | 'anonymousStructOf' | 'awaitedOf'> {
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
 * arguments fit as its variance says, tuples of as many elements, an anonymous struct (or a nominal
 * struct, as its shape) into a shape of the same fields, or a function into a function type of its
 * shape, taking what it takes and giving what it gives, into a future's value where one is
 * expected. A recursive type is related as it unfolds, a pair met again holding, so relating one
 * ends.
 */
export function fitsByParts(found: Type, expected: Type, relation: PartsRelation): boolean {
  return relation.relating.relate(found, expected, true, (value, place) => {
    if (value.kind === 'function' && place.kind === 'function') {
      return functionFits(value, place, relation);
    }
    if (place.kind !== 'tuple' && place.kind !== 'anonymous' && place.kind !== 'nominal') {
      return false;
    }
    const from =
      place.kind === 'anonymous' && value.kind !== 'anonymous'
        ? relation.anonymousStructOf(value)
        : value;
    return from !== undefined && pairsFit(pairedFitParts(from, place, relation), relation);
  });
}

/** Packs pass values exactly, while an unpacked function may convert its return into a future. */
function functionFits(value: FunctionType, place: FunctionType, relation: PartsRelation): boolean {
  const packed = value.pack !== undefined || place.pack !== undefined;
  const parts = packed ? { ...relation, fits: relation.same } : relation;
  return matchFunctionParts(value, place, (part) => {
    if (part.role === 'result' && !packed) {
      return (
        resultFitOf(
          part.first,
          part.second,
          (from, to) => relation.attempt(() => relation.fits(from, to)),
          relation,
        ) !== undefined
      );
    }
    return fitsPosition(part, parts);
  });
}

/** Whether each corresponding pair fits in the direction of its own position. */
export function pairsFit(pairs: readonly TypePair[] | undefined, relation: PartsRelation): boolean {
  return pairs?.every((part) => fitsPosition(part, relation)) === true;
}

function fitsPosition({ first, second, variance }: TypePair, relation: PartsRelation): boolean {
  switch (variance.kind) {
    case 'covariant':
      return relation.fits(first, second);
    case 'contravariant':
      return relation.fits(second, first);
    case 'ordered':
      return (
        first.kind === 'error' ||
        second.kind === 'error' ||
        relation.ordered(variance.order, first, second)
      );
    default:
      return relation.same(second, first);
  }
}
