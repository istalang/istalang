/**
 * The errors a module's parse, its imports and its names hold, by the top-level item each stands in: what
 * checking the item doesn't report again, so whoever judges one item alone
 * (used-code/index.ts, constants/checked-clean.ts) asks here. One in no item, such as an
 * import's, is every item's, since nothing says what the module holds then.
 */

import { isError } from '../../../../../foundation/diagnostics/diagnostic.ts';
import { lastIndexAtMost } from '../../../../../foundation/structures/collections/sorted.ts';
import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { Span } from '../../../../../foundation/text/span.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { Declaration } from '../../../../syntax/declarations/index.ts';
import { isModuleDirective } from '../../../../syntax/declarations/module-directives.ts';
import type { SyntaxNode, SyntaxTree } from '../../../../syntax/tree/index.ts';
import { extentIn } from '../../../../syntax/tree/traversal.ts';
import type { CheckerContext } from '../../../contexts/context.ts';

/** An error of a module's text: the item it stands in, and where it starts. */
export interface TextMistake {
  readonly item: Declaration | undefined;
  readonly start: number;
}

export function textMistakesIn(
  { inputs, bindings }: Pick<CheckerContext, 'inputs' | 'bindings'>,
  module: ModuleId,
): readonly TextMistake[] {
  const tree = inputs.treeOf(module);
  const reported = [...tree.diagnostics, ...bindings.diagnosticsOf(module)]
    .filter(isError)
    .map(({ span }) => span.start);
  return [...reported, ...inputs.unloadedImportsIn(module)].map((start) => ({
    item: itemAt(tree, start),
    start,
  }));
}

/** Whether one of `mistakes`, its module's, is `item`'s. */
export function isMistakenText(mistakes: readonly TextMistake[], item: Declaration): boolean {
  return mistakes.some((each) => each.item === undefined || each.item === item);
}

/** The top-level item of `module` that `node` is or stands in. */
export function itemHolding(
  { inputs }: Pick<CheckerContext, 'inputs'>,
  module: ModuleId,
  node: SyntaxNode,
): Declaration | undefined {
  const outermost = inputs.holdersOf(module, node).at(-1);
  return inputs
    .itemsOf(module)
    .find((item): item is Declaration => item.kind !== 'Invalid' && item === outermost);
}

/** The item of `tree` holding `offset`: any but its imports and re-exports. */
export function itemAt(tree: SyntaxTree, offset: number): Declaration | undefined {
  const extents = extentsIn(tree);
  const found = extents[lastIndexAtMost(extents, ({ start }) => start, offset)];
  return found !== undefined && offset < found.end ? found.item : undefined;
}

/** An item, and what of its tree's text it covers. */
interface ItemExtent extends Span {
  readonly item: Declaration;
}

const extentsOfTrees = new WeakMap<SyntaxTree, readonly ItemExtent[]>();

/** The items of `tree` but its imports and re-exports, in the order they stand. */
function extentsIn(tree: SyntaxTree): readonly ItemExtent[] {
  return memo(extentsOfTrees, tree, () =>
    tree.root.items.flatMap((item) =>
      item.kind === 'Invalid' || isModuleDirective(item) ? [] : [{ item, ...extentIn(tree, item) }],
    ),
  );
}
