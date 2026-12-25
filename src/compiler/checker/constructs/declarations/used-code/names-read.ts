/**
 * The names a piece of a module's text reads: what an item uses (index.ts), and the constants a
 * function's or a constant's code reads (../expansion/run-code.ts), are both told by its
 * identifiers, so one walk answers both.
 */

import type { Bindings } from '../../../../binder/bindings.ts';
import type { Entity } from '../../../../binder/entities/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { SyntaxNode, SyntaxTree } from '../../../../syntax/tree/index.ts';
import { nodesUnder } from '../../../../syntax/tree/traversal.ts';

/** The names read under a node: the top-level entities, each by a name written for it, and the rest. */
interface NamesRead {
  readonly topLevel: ReadonlyMap<Entity, string>;
  /** The names no entity answers: a member's, which only a type gives a meaning. */
  readonly members: ReadonlySet<string>;
}

/** The names the text of `module` under `node` reads. */
export function namesReadUnder(
  bindings: Pick<Bindings, 'entityOf' | 'isTopLevel'>,
  tree: SyntaxTree,
  module: ModuleId,
  node: SyntaxNode,
): NamesRead {
  const topLevel = new Map<Entity, string>();
  const members = new Set<string>();
  for (const each of nodesUnder(tree, node)) {
    if (each.kind === 'Identifier') {
      const entity = bindings.entityOf(module, each);
      if (entity === undefined) {
        members.add(each.text);
      } else if (bindings.isTopLevel(entity)) {
        topLevel.set(entity, each.text);
      }
    }
  }
  return { topLevel, members };
}
