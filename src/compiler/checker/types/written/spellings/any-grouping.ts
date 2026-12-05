/**
 * A bare `any`'s grouping (§8.3, §4.2): the parser keeps `any X & Y & T` as one node, since only
 * resolution tells a trait or a shape from a type, and this splits it at the first name that is a
 * type, so `any X & T` is `any(X) & T`. Its first name is the `any`'s whatever it names, as a
 * call-like `any(…)`'s is, a struct type there taken as its shape. A name is a type as
 * `operandKindOf` reads it, so formatting reads the grouping as data through compiler/compile, since the
 * formatter can't import the checker.
 */

import type { Bindings } from '../../../../binder/bindings.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { SyntaxTree } from '../../../../syntax/tree/index.ts';
import { nodesUnder } from '../../../../syntax/tree/traversal.ts';
import type { AnyGroupings, AnyType } from '../../../../syntax/types/any-types.ts';
import { operandKindOf } from '../names/operand-kinds.ts';

/**
 * How many of bare `node`'s names its `any` takes, the rest meeting it; undefined where a name
 * before the first type names nothing, so the grouping isn't known.
 */
export function anyGroupingOf(
  bindings: Bindings,
  tree: SyntaxTree,
  module: ModuleId,
  node: AnyType,
): number | undefined {
  for (const [index, name] of node.operands.entries()) {
    if (index > 0) {
      const kind = operandKindOf(bindings, tree, module, name);
      if (kind === undefined) {
        return undefined;
      }
      if (kind === 'type') {
        return index;
      }
    }
  }
  return node.operands.length;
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
      const taken = anyGroupingOf(bindings, tree, module, node);
      if (taken !== undefined) {
        groupings.set(node, taken);
      }
    }
  }
  return groupings;
}
