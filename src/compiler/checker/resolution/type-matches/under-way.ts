/**
 * The reductions of type `match` uses under way (type-matches.ts, the banner): each use being
 * reduced, by type key, with the case it picked once it picked one, which finding a use's recursion
 * reads instead of matching that use's cases again; and the verdicts a finding reaches.
 */

import type { FieldsNode } from '../../../syntax/types/conditions.ts';
import { unparenthesizedType } from '../../../syntax/types/readings.ts';
import type { RecursiveUse, Type } from '../../types/type/index.ts';
import type { CaseForm } from '../../types/written/matches/type-match.ts';

/**
 * What reducing a use found of one reached again while its reduction was under way
 * (type-matches.ts): `use` is recursive, its case writing `origin`; or no struct type holds it on its way back, so it
 * would be itself, no type.
 */
export type RecursionVerdict =
  | { readonly kind: 'recursive'; readonly origin: FieldsNode; readonly use: RecursiveUse }
  | { readonly kind: 'itself' };

/** The verdicts finding a use's recursion reached, by type key. */
export type Recursion = ReadonlyMap<string, RecursionVerdict>;

/**
 * A use being reduced, and the case it picked once it picked one with no union distributing: until
 * then its cases' patterns are being matched, so a reduction reaching it again was reached from a
 * pattern, which no struct type it writes holds.
 */
export interface UnderWay {
  readonly use: RecursiveUse;
  picked?: CaseForm | undefined;
}

/**
 * Reductions under way: the uses being reduced, in order, by type key; while finding which uses are
 * recursive, what was found so far, kept nowhere else (`TypeMatchReductions`'s `#recursionOf`); and
 * while closing recursive uses, the index of each among the bodies closing (its `#closed`).
 */
export interface Reducing {
  readonly underWay: Map<string, UnderWay>;
  readonly found?: Map<string, RecursionVerdict> | undefined;
  readonly closing?: ReadonlyMap<string, number> | undefined;
}

/** What `reduce` gives, with `use` under way in `scope` meanwhile. */
export function reducingWith(
  scope: Reducing,
  key: string,
  use: RecursiveUse,
  reduce: (underWay: UnderWay) => Type,
): Type {
  const underWay: UnderWay = { use };
  scope.underWay.set(key, underWay);
  try {
    return reduce(underWay);
  } finally {
    scope.underWay.delete(key);
  }
}

/** The struct type the case `picked` writes, when it writes one. */
export function structCaseOf(picked: CaseForm | undefined): FieldsNode | undefined {
  const written = picked === undefined ? undefined : unparenthesizedType(picked.node.type);
  return written?.kind === 'Fields' ? written : undefined;
}

/**
 * Whether two findings reached the same uses with the same verdicts, each writing one struct type.
 */
export function sameRecursion(first: Recursion, second: Recursion): boolean {
  return (
    first.size === second.size &&
    [...first].every(([key, verdict]) => {
      const other = second.get(key);
      return (
        other?.kind === verdict.kind &&
        (verdict.kind === 'itself' ||
          (other.kind === 'recursive' && other.origin === verdict.origin))
      );
    })
  );
}
