/**
 * Recursive types (§4.6), which are known: a node of a cyclic graph, and a type `match` use reached
 * again while it reduces, standing for the type it reduces to. Their readers unfold them, and read
 * the outer form a value is laid out in through them and through differences.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { RecursiveLabel } from './alias-uses.ts';
import type { DifferenceType, Type, WrittenThrough } from './index.ts';

/**
 * A recursive type (§4.6): a node of an immutable, minimized cyclic graph whose nodes are ordinary
 * types, a recursive type of the same graph standing wherever a node is reached again. Its identity
 * is its structure (equi-recursive): two graphs whose nodes unfold alike are one type, whatever
 * aliases wrote them, so its key is its graph's canonical spelling (identity/type-keys/index.ts).
 * It stands for what it unfolds to, its node's body (`unfoldRecursive`); no fold or unfold is ever
 * written. Only closing a group of bodies builds one (algebra/recursion/closing.ts
 * `closeRecursive`): a recursive alias's group, or the recursive uses of type `match`es a reduction
 * reaches (resolution/type-matches/type-matches.ts).
 */
export interface RecursiveType extends WrittenThrough {
  readonly kind: 'recursive';
  readonly graph: RecursiveGraph;
  readonly node: number;
}

/**
 * The nodes of a recursive type's graph: each one's body, the node as a recursive type (`types`,
 * the one object standing for it inside every body), and the alias it reads as, which messages and
 * hovers print and which identifies nothing; a node no alias wrote has none.
 */
export interface RecursiveGraph {
  readonly nodes: readonly Type[];
  readonly types: readonly RecursiveType[];
  readonly labels: readonly (RecursiveLabel | undefined)[];
}

/** What the recursive type `type` stands for (§4.6): its node's body. */
export function unfoldRecursive(type: RecursiveType): Type {
  return type.graph.nodes[type.node] ?? unreachable('A recursive type outside its graph.');
}

/**
 * `type`, as a value of it is built and taken apart: what a recursive type unfolds to (§4.6), the
 * same type by identity; any other type as it is.
 */
export function unfolded(type: Type): Type {
  return type.kind === 'recursive' ? unfoldRecursive(type) : type;
}

/**
 * The type whose outer form a value of `type` is laid out in: `unfolded`, and a difference as its
 * left side (proposal 21, Rule 6), so a value of `(Int, Int) - (0, 0)` is a pair. Unlike the
 * algebra's `withoutDifferences`, it reads the outermost level only, so the parts keep theirs.
 */
export function outerLayoutOf(type: Type): LaidOutType {
  return laidOutThrough(type).laidOut;
}

/**
 * `outerLayoutOf`'s one walk, with the right side of every difference it passed through, outermost
 * first: what a value laid out so is known not to be.
 */
export function laidOutThrough(type: Type): {
  readonly laidOut: LaidOutType;
  readonly takenOut: readonly Type[];
} {
  switch (type.kind) {
    case 'difference': {
      const inner = laidOutThrough(type.of);
      return { laidOut: inner.laidOut, takenOut: [type.minus, ...inner.takenOut] };
    }
    case 'recursive':
      return laidOutThrough(unfoldRecursive(type));
    default:
      return { laidOut: type, takenOut: nothingTakenOut };
  }
}

/** The right sides a layout through no difference passed, shared, since most types pass none. */
const nothingTakenOut: readonly Type[] = [];

/** A type as `outerLayoutOf` reads it: no recursive type, no difference, at its outer level. */
export type LaidOutType = Exclude<Type, RecursiveType | DifferenceType>;
