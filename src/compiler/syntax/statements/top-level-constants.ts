/**
 * Finding a module's top-level constant by the name it binds: how tooling reads a constant it
 * knows by name, as the toolchain reads a manifest's `const package` (proposal 18), and how the
 * package manager finds the code to edit.
 */

import { targetNames } from '../patterns/readings.ts';
import type { SyntaxTree } from '../tree/index.ts';
import type { Identifier } from '../tree/node.ts';
import type { VariableDeclaration } from './index.ts';

/** The top-level `const` of `tree` binding `name`, with the name it binds. */
export function topLevelConstant(
  tree: SyntaxTree,
  name: string,
): { readonly declaration: VariableDeclaration; readonly name: Identifier } | undefined {
  for (const item of tree.root.items) {
    if (item.kind === 'VariableDeclaration' && !item.isMutable) {
      const bound = item.targets.flatMap(targetNames).find(({ text }) => text === name);
      if (bound !== undefined) {
        return { declaration: item, name: bound };
      }
    }
  }
  return undefined;
}
