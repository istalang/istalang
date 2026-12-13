/**
 * The four relations between types that lifetimes and copies are stated over (proposal 25B, rule
 * 5), each named once: what a value holds by value (`contains`), whether two values may share a
 * node (`mayShare`), which handles a value may reach (`reaches`, the declaration graph), and
 * whether two handles may be one (`mayAlias`). A type parameter or an `any`, at any depth, contains,
 * may share with and reaches everything.
 *
 * - **Handles at the grain of their declarations** (`reaches`, reach.ts's `handles` grain): the
 *   handles a value holds directly and those it may reach through their cells, type arguments not
 *   told apart, while `mayAlias` unifies a handle's own type arguments.
 * - **Containing is by value:** through fields, elements and variants, never behind a handle.
 * - **Sharing is through an unbounded node** both contain (`@UnboundedSize`, `isUnbounded`): a
 *   wrapper shares with what it wraps, and two siblings with each other.
 * - **Types are compared as values convert,** not by spelling: a conversion that doesn't rebuild a
 *   value (a literal to its base, a function's sendability erased, a value into a wider union)
 *   leaves one node under both types. Two types may be one (`mayBeOne`) unless their shapes tell them
 *   apart: another primitive, another declaration, or type arguments told apart alike; a type
 *   parameter is a wildcard, and a function, a union or a structural type matches anything.
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { isHandleType } from '../../../types/properties/handles.ts';
import { foldValue, heldView } from '../../../types/properties/value-walk.ts';
import type { NominalType, Type } from '../../../types/type/index.ts';
import { baseOf } from '../../../types/type/literals.ts';
import { type HandleReach, isUnknown, reachOf } from './reach.ts';

/** The four relations (the banner), over one checker's types. */
export interface TypeRelations {
  /** Whether a value of `type` may hold a value of `part` by value. */
  readonly contains: (type: Type, part: Type) => boolean;
  /**
   * Whether a value of `type` may hold an unbounded node by value, a type parameter's or an `any`'s
   * included: the values whose second holder a write can copy unboundedly (rule 1).
   */
  readonly holdsUnbounded: (type: Type) => boolean;
  /** Whether values of `first` and `second` may share a node. */
  readonly mayShare: (first: Type, second: Type) => boolean;
  /** The handles a value of `type` may reach. */
  readonly reaches: (type: Type) => HandleReach;
  /** Whether a handle of `first` and one of `second` may be one handle. */
  readonly mayAlias: (first: NominalType, second: NominalType) => boolean;
}

/** What the relations read of types beyond the checker. */
export interface RelationFacts {
  /** Whether values of `type` are unbounded nodes (`@UnboundedSize`). */
  readonly isUnbounded: (type: NominalType) => boolean;
}

/** The four relations over `checker`'s types (the banner). */
export function typeRelations(checker: CheckerContext, facts: RelationFacts): TypeRelations {
  const contained = new Map<string, Contained>();
  const containedIn = (type: Type) =>
    memo(contained, checker.typeKeys.typeKey(type), () => containedOf(checker, type));
  const unbounded = (type: Type) =>
    [...containedIn(type).types].filter(
      (each): each is NominalType => each.kind === 'nominal' && facts.isUnbounded(each),
    );
  return {
    contains: (type, part) => {
      const { anything, types } = containedIn(type);
      return anything || isUnknown(part) || [...types].some((each) => mayBeOne(each, part));
    },
    holdsUnbounded: (type) => containedIn(type).anything || unbounded(type).length > 0,
    mayShare: (first, second) =>
      containedIn(first).anything ||
      containedIn(second).anything ||
      unbounded(first).some((each) => unbounded(second).some((other) => mayBeOne(each, other))),
    reaches: (type) => reachOf(checker, type, { grain: 'handles', isUnbounded: facts.isUnbounded }),
    mayAlias: (first, second) => mayBeOne(first, second),
  };
}

/** What a value of a type holds by value: any value at all, or values of `types`. */
interface Contained {
  readonly anything: boolean;
  readonly types: ReadonlySet<Type>;
}

/** What a value of `type` holds by value, itself included (`Contained`). */
function containedOf(checker: CheckerContext, type: Type): Contained {
  const nothing: Contained = { anything: false, types: new Set() };
  return foldValue<Contained>(heldView(checker), type, {
    again: () => nothing,
    own: (part) =>
      isUnknown(part)
        ? { anything: true, types: new Set() }
        : { ...nothing, types: new Set([part]) },
    join: (first, second) => ({
      anything: first.anything || second.anything,
      types: new Set([...first.types, ...second.types]),
    }),
    enters: (part) => !isHandleType(part),
    settled: ({ anything }) => anything,
  });
}

/** Whether a value of `first` may be one of `second` once converted (the banner). */
function mayBeOne(first: Type, second: Type): boolean {
  const one = baseOf(first);
  const other = baseOf(second);
  if (isUnknown(one) || isUnknown(other) || isWide(one) || isWide(other)) {
    return true;
  }
  if (one.kind === 'nominal' && other.kind === 'nominal') {
    return one.entity === other.entity && pairwise(one.arguments, other.arguments);
  }
  if (one.kind === 'tuple' && other.kind === 'tuple') {
    return pairwise(one.elements, other.elements);
  }
  if (one.kind === 'primitive' && other.kind === 'primitive') {
    return one.name === other.name;
  }
  return false;
}

/** Whether a type matches others of other shapes (the banner). */
function isWide(type: Type): boolean {
  switch (type.kind) {
    case 'function':
    case 'union':
    case 'meet':
    case 'difference':
    case 'anonymous':
    case 'mapped':
    case 'recursive':
      return true;
    default:
      return false;
  }
}

/** Whether two lists of types are as long, and each pair may be one. */
function pairwise(first: readonly Type[], second: readonly Type[]): boolean {
  return (
    first.length === second.length &&
    first.every((each, index) => mayBeOne(each, second[index] as Type))
  );
}
