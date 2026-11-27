/**
 * A bare `any`'s grouping (§8.3, §4.2): the parser keeps `any X & Y & T` as one node, since only
 * resolution tells a trait from a type, and this splits it at the first name that isn't a trait, so
 * `any X & T` is `any(X) & T`. Its first name is the `any`'s whatever it names, as a call-like
 * `any(…)`'s is: what isn't a trait there is reported, never split off. A name is a trait as the
 * binder resolved it, so formatting reads the grouping as data through compiler/compile, since the
 * formatter can't import the checker.
 */

import type { Bindings } from '../../../binder/bindings.ts';
import { namesTrait } from '../../../binder/entities/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { SyntaxTree } from '../../../syntax/tree/index.ts';
import { lastName } from '../../../syntax/tree/node.ts';
import { nodesUnder } from '../../../syntax/tree/traversal.ts';
import type { AnyGroupings, AnyType } from '../../../syntax/types/constraints.ts';

/**
 * How many of bare `node`'s names its `any` takes, the rest meeting it; undefined where a name
 * before the first that isn't a trait names nothing, so the grouping isn't known.
 */
export function anyGroupingOf(
  bindings: Bindings,
  module: ModuleId,
  node: AnyType,
): number | undefined {
  for (const [index, name] of node.traits.entries()) {
    if (index > 0) {
      if (name.kind !== 'NamedType') {
        return index;
      }
      const entity = bindings.entityOf(module, lastName(name.path));
      if (entity === undefined) {
        return undefined;
      }
      if (!namesTrait(entity)) {
        return index;
      }
    }
  }
  return node.traits.length;
}

/** How each bare `any` of `tree`, module `module`'s, groups its names, where they told. */
export function anyGroupingsIn(
  bindings: Bindings,
  module: ModuleId,
  tree: SyntaxTree,
): AnyGroupings {
  const groupings = new Map<AnyType, number>();
  for (const node of nodesUnder(tree, tree.root)) {
    if (node.kind === 'AnyType' && node.form === 'bare') {
      const taken = anyGroupingOf(bindings, module, node);
      if (taken !== undefined) {
        groupings.set(node, taken);
      }
    }
  }
  return groupings;
}
