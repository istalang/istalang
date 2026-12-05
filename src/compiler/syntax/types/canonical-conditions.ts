/**
 * The canonical form of conditions as facts (`ista fmt`, proposal 22, decision 23): what the
 * checker hands the formatter (compiler/compile), since only resolution tells a trait or a shape
 * from a type, and so which form reads the same.
 */

import type { ConditionNode, ConditionPartNode, ConditionRelation } from './conditions.ts';

/** Where a module's conditions differ from their canonical form. */
export interface CanonicalConditions {
  /** Each part whose canonical relation isn't the one written: a keyword, or `bare` for none. */
  readonly relations: ReadonlyMap<ConditionPartNode, ConditionRelation | 'bare'>;
  /** The conditions whose `and` and `or` write as `&` and `|`, each of their terms bare. */
  readonly joined: ReadonlySet<ConditionNode>;
}

/** The relation `part` stands with in canonical form, undefined for none: as written, unless told. */
export function canonicalRelationOf(
  relations: CanonicalConditions['relations'] | undefined,
  part: ConditionPartNode,
): ConditionRelation | undefined {
  const canonical = relations?.get(part) ?? part.relation;
  return canonical === 'bare' ? undefined : canonical;
}
