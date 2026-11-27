/**
 * The written body of a function lowering compiles, and the text a nested function covers. The tree
 * holds a function's body apart from its declaration (syntax/tree/index.ts), so lowering finds it
 * in the tree of the module declaring it.
 */

import type { ModuleId } from '../../program/module-ids.ts';
import { programModule } from '../../program/modules.ts';
import type { Program } from '../../program/program.ts';
import {
  type FunctionDeclaration,
  nestedFunctionSpan,
} from '../../syntax/declarations/functions.ts';
import type { Lambda } from '../../syntax/expressions/closures/lambdas.ts';
import type { Block } from '../../syntax/statements/index.ts';
import { bodyOf } from '../../syntax/tree/index.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';

/**
 * The body written for `declaration`, a function of `module`; undefined for one written without.
 */
export function writtenBodyOf(
  program: Program,
  module: ModuleId,
  declaration: FunctionDeclaration,
): Block | undefined {
  return bodyOf(programModule(program, module).tree, declaration);
}

/** The text `node`, a lambda or local function of `module`, covers: what its closure stands for. */
export function nestedSpanOf(
  program: Program,
  module: ModuleId,
  node: Lambda | FunctionDeclaration,
): AnchoredSpan {
  return node.kind === 'Lambda'
    ? node.span
    : nestedFunctionSpan(node, writtenBodyOf(program, module, node));
}
