/**
 * The std's extern functions as the runtime binds them: each under the key lowering gives its
 * declaration, so a test reads what the checker knows of one by the key a Definition's entry
 * names.
 */

import type { Checker } from '../compiler/checker/check.ts';
import { keyOf } from '../compiler/lowering/tables/keys/extern-keys.ts';
import { stdNameOf } from '../compiler/program/module-ids.ts';
import {
  declaredFunctions,
  type FunctionDeclaration,
} from '../compiler/syntax/declarations/functions.ts';
import { everyStdModule } from './std-modules.test-kit.ts';

/** A std extern function: its key, its module's std name, and its declaration. */
interface StdExtern {
  readonly key: string;
  readonly module: string;
  readonly declaration: FunctionDeclaration;
}

interface StdExterns {
  readonly checker: Checker;
  readonly externs: readonly StdExtern[];
}

/** Every extern function the std modules declare, checked in one program. */
export function stdExterns(): StdExterns {
  const { checker, modules } = everyStdModule();
  const externs = modules.flatMap(([, module]) =>
    declaredFunctions(module.tree.root).flatMap((declaration) =>
      declaration.isExtern
        ? [
            {
              key: keyOf(checker, declaration, checker.parametersOf(declaration)),
              module: stdNameOf(module.id) ?? module.id,
              declaration,
            },
          ]
        : [],
    ),
  );
  return { checker, externs };
}
