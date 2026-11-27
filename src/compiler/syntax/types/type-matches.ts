/**
 * What a type `match` case's pattern declares (§4.6): its `infer` variables, at any depth, which
 * the binder makes visible in the case and the checker binds to the subject's parts; and where a
 * node stands among type `match`es, which decides where `infer` may be written (only in a case's
 * pattern) and where a use of a type `match` alias stays as written (inside one).
 */

import type { WildcardPattern } from '../patterns/index.ts';
import type { SyntaxNode, SyntaxTree } from '../tree/index.ts';
import type { Invalid, NodeOf } from '../tree/node.ts';
import { fieldChildrenOf, parentOf } from '../tree/traversal.ts';
import type { StructConstraint } from './constraints.ts';
import type { InferType, TypeNode } from './index.ts';

/** The `infer` types `node` holds, at any depth, in the order written. */
export function inferTypesIn(node: SyntaxNode): readonly InferType[] {
  const inner = fieldChildrenOf(node).flatMap(inferTypesIn);
  return node.kind === 'InferType' ? [node, ...inner] : inner;
}

/**
 * Where a node stands among type `match`es: in a case's pattern, elsewhere inside one, or outside.
 */
type MatchPlace = 'pattern' | 'match' | 'outside';

/** Where `node` stands in `tree` among type `match`es: the innermost one holding it decides. */
export function matchPlaceOf(tree: SyntaxTree, node: SyntaxNode): MatchPlace {
  let child = node;
  for (let parent = parentOf(tree, node); parent !== undefined; parent = parentOf(tree, parent)) {
    if (parent.kind === 'TypeCase' && parent.pattern === child) {
      return 'pattern';
    }
    if (parent.kind === 'TypeMatch') {
      return 'match';
    }
    child = parent;
  }
  return 'outside';
}

/**
 * `match D:` and its cases (§4.6): the whole body of a type alias or an associated type, the type
 * of its first case matching the subject. `match (A, B):` matches two at once, as a tuple.
 */
export interface TypeMatch extends NodeOf<'TypeMatch'> {
  readonly subject: TypeNode;
  readonly cases: readonly (TypeCase | Invalid)[];
}

/**
 * `case Field<infer T>: T`: what the subject must be, and the type the case gives. A pattern is a
 * type, which may hold `infer`, a struct constraint (`case struct { id: infer K }:`), or `_`.
 */
export interface TypeCase extends NodeOf<'TypeCase'> {
  readonly pattern: CasePattern;
  readonly type: TypeNode;
}

/** What a type `match` case matches: a type's form, a struct constraint, or any type (`_`). */
export type CasePattern = TypeNode | StructConstraint | WildcardPattern;
