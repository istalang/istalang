/**
 * What a module asks of its host, read from its tree alone: each extern declaration's head as
 * written (§17.2). The package manager lists these before a package is added (proposal 18), so
 * reading them needs no checking.
 */

import { textOf } from '../../foundation/text/span.ts';
import { spanIn } from '../syntax/tree/positions.ts';
import type { ModuleId } from './module-ids.ts';
import { programModule } from './modules.ts';
import type { Program } from './program.ts';

/**
 * The heads of the extern declarations `module` makes, as written (§17.2): what the host must
 * provide for it, which the package manager lists before a package is added (proposal 18).
 */
export function externHeadsOf(program: Program, module: ModuleId): readonly string[] {
  const { tree } = programModule(program, module);
  return tree.root.items.flatMap((item) =>
    item.kind === 'ExternConstantDeclaration' ||
    item.kind === 'ExternStructDeclaration' ||
    (item.kind === 'FunctionDeclaration' && item.isExtern)
      ? [textOf(tree.source, spanIn(tree, item.span)).trim()]
      : [],
  );
}
