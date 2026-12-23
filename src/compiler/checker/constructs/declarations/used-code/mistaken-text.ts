/**
 * The errors a module's parse and its names hold, by the top-level item each stands in: what
 * checking the item doesn't report again, so whoever judges one item alone
 * (used-code/index.ts, constants/checked-clean.ts) asks here. One in no item, such as an
 * import's, is every item's, since nothing says what the module holds then.
 */

import { isError } from '../../../../../foundation/diagnostics/diagnostic.ts';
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
  return [...tree.diagnostics, ...bindings.diagnosticsOf(module)]
    .filter(isError)
    .map(({ span: { start } }) => ({ item: itemAt(tree, start), start }));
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
  return tree.root.items.find((item): item is Declaration => {
    if (item.kind === 'Invalid' || isModuleDirective(item)) {
      return false;
    }
    const { start, end } = extentIn(tree, item);
    return start <= offset && offset < end;
  });
}
