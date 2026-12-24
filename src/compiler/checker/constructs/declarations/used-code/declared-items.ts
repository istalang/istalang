/**
 * What the modules checked by use declare, looked up by what a used item leaves unresolved: a
 * member's name, which may be any function's of that name, and a type, which some item names only
 * if one of these modules declares it.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';

export interface DeclaredItems {
  readonly functionsNamed: (name: string) => readonly FunctionDeclaration[];
  /** Whether `node` is one of the modules' items. */
  readonly holds: (node: SyntaxNode) => boolean;
}

/** The items `modules` declare. */
export function declaredItemsIn(
  { inputs }: Pick<CheckerContext, 'inputs'>,
  modules: readonly ModuleId[],
): DeclaredItems {
  const items = modules.flatMap((module) => inputs.itemsOf(module));
  const functions = Map.groupBy(
    items.filter((item) => item.kind === 'FunctionDeclaration'),
    (item) => item.name.text,
  );
  const held = new Set<SyntaxNode>(items);
  return {
    functionsNamed: (name) => functions.get(name) ?? [],
    holds: (node) => held.has(node),
  };
}
