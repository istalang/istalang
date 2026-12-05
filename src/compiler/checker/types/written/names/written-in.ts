/**
 * Where a written node is read: its module, its tree, and what its names are bound to, which every
 * reader of written names takes together.
 */

import type { Bindings } from '../../../../binder/bindings.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { SyntaxTree } from '../../../../syntax/tree/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';

/** Where a written node is read: its module, its tree, and what its names are bound to. */
export interface WrittenIn {
  readonly bindings: Bindings;
  readonly tree: SyntaxTree;
  readonly module: ModuleId;
}

/** Where `module`'s written nodes are read, for `checker`. */
export function writtenInOf(checker: CheckerContext, module: ModuleId): WrittenIn {
  return { bindings: checker.bindings, tree: checker.inputs.treeOf(module), module };
}
