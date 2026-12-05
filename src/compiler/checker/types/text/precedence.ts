/**
 * Where a type printed inside another takes parentheses (§5.2, proposal 21 Rule 6): `-` binds
 * tighter than `&`, which binds tighter than `|` and `->`, `-` groups to the left, and `?` and
 * `.`/`[` bind tightest. A type written through an alias reads as one name and never takes them.
 */

import { namedSpelling } from '../type/alias-uses.ts';
import type { Type, UnionType } from '../type/index.ts';
import { isPrimitive } from '../type/primitives.ts';

/** Where a type stands inside a meet or a difference: a meet's part, or a difference's side. */
export type OperandSide = 'meet' | 'of' | 'minus';

/** Whether `type` reads as a meet: a meet, or an `any` type naming a trait twice. */
export function printsAsMeet(type: Type): boolean {
  return type.kind === 'any'
    ? new Set(type.constraints.map(({ trait }) => trait)).size < type.constraints.length
    : type.kind === 'meet';
}

/** What `type` prints `?` after: its one member beside `None`, if that is all it holds. */
export function soleMemberBesideNone(type: UnionType): Type | undefined {
  const others = type.members.filter((each) => !isPrimitive(each, 'None'));
  const [only] = others;
  return others.length === 1 ? only : undefined;
}

/** Whether `type` takes parentheses before `.` or `[`. */
export function groupedAsOwner(type: Type): boolean {
  return (
    namedSpelling(type) === undefined &&
    (type.kind === 'union' ||
      type.kind === 'function' ||
      type.kind === 'difference' ||
      printsAsMeet(type))
  );
}

/** Whether `type` takes parentheses as a union's member, whose result would take what follows. */
export function groupedAsMember(type: Type): boolean {
  return type.kind === 'function' && namedSpelling(type) === undefined;
}

/** Whether `type` takes parentheses before `?`, which binds tighter than a meet or a difference. */
export function groupedBeforeOptional(type: Type): boolean {
  return (
    groupedAsMember(type) ||
    (namedSpelling(type) === undefined && (printsAsMeet(type) || type.kind === 'difference'))
  );
}

/** Whether `type` takes parentheses on `side` of a meet or a difference. */
export function groupedAsOperand(type: Type, side: OperandSide): boolean {
  return (
    namedSpelling(type) === undefined &&
    (type.kind === 'function' ||
      (type.kind === 'union' && soleMemberBesideNone(type) === undefined) ||
      (printsAsMeet(type) && side !== 'meet') ||
      (type.kind === 'difference' && side === 'minus'))
  );
}
