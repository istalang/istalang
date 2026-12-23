/**
 * Whether code a constant's call reaches may run (orm-foundations design §2): the one rule, which
 * lowering asks of each declaration's module before naming it by its key, and of each body it reads
 * before writing it (`CheckedClean`), since only lowering knows every function the call reaches,
 * those its arguments' values hold among them.
 *
 * - A function is checked as its whole top-level item, so a mistake in its annotations or its
 *   signature stops the call as one in its body does. The item of a constant isn't: checking it
 *   computes its value, which lowering asks for itself where code reads it.
 * - A module's text and names count too: checking its code doesn't report a parse or binder error
 *   again.
 * - The mistake is reported where it is, so the constant calling into it reports nothing more.
 */

import { isError } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Declaration } from '../../../../syntax/declarations/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { CheckedClean } from '../../../surface/declared/constants/constant-evaluator.ts';

/** What `checker` answers lowering of the entry computing. */
export function checkedCleanOf(checker: CheckerContext): CheckedClean {
  return (module, declaration) => {
    const item = declaration && itemOf(checker, module, declaration);
    if (item !== undefined) {
      checker.checkItem(module, item);
    }
    const written = [
      ...checker.inputs.treeOf(module).diagnostics,
      ...checker.bindings.diagnosticsOf(module),
    ];
    return !(
      written.some(isError) ||
      checker.entries
        .notesReached()
        .some((note) => note.kind === 'diagnostic' && isError(note.diagnostic))
    );
  };
}

/** The top-level item of `module` holding `declaration`, or `declaration` itself. */
function itemOf(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): Declaration | undefined {
  const outermost = checker.inputs.holdersOf(module, declaration).at(-1);
  return checker.inputs
    .itemsOf(module)
    .find((item): item is Declaration => item.kind !== 'Invalid' && item === outermost);
}
