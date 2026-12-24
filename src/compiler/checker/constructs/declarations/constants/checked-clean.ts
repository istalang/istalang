/**
 * Whether code a constant's call reaches may run (orm-foundations design §2): the one rule, which
 * lowering asks of each declaration before naming it by its key, and of each body before writing it
 * (`CheckedClean`), since only lowering knows every function the call reaches, those its arguments'
 * values hold among them.
 *
 * - A function is checked as its whole top-level item, so a mistake in its annotations or its
 *   signature stops the call as one in its body does. The item of a constant isn't: checking it
 *   computes its value, which lowering asks for itself where code reads it.
 * - The item's text and names count too (mistaken-text.ts). A mistake elsewhere in its module stops
 *   nothing.
 * - What the code instantiates must hold there too (../noted-checks/index.ts), the constant's own
 *   call included: a body is written as one instantiation makes it.
 * - Only what lowering or a run would break on is asked. The rules over a function's flow (its
 *   lifetimes, its lends) are left to whoever checks or uses the constant, to which the call's code
 *   is noted (`constantRun`): a build uses it with the constant, since it ran (used-code.ts).
 * - The mistake is reported where it is, so the constant calling into it reports nothing more.
 */

import { isError } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { VariableDeclaration } from '../../../../syntax/statements/index.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { CheckedClean } from '../../../surface/declared/constants/constant-evaluator.ts';
import { isMistakenText, itemHolding, textMistakesIn } from '../used-code/mistaken-text.ts';

/** What `checker` answers lowering of the entry computing the value of `constant`, of `module`. */
export function checkedCleanOf(
  checker: CheckerContext,
  module: ModuleId,
  constant: VariableDeclaration,
): CheckedClean {
  const run = new Set<SyntaxNode>();
  const isClean = (declaring: ModuleId, node: SyntaxNode, isBody: boolean) => {
    const item = itemHolding(checker, declaring, node);
    if (item === undefined) {
      return true;
    }
    if (!run.has(item)) {
      run.add(item);
      const at = constant.initializer.span;
      checker.entries.note({ kind: 'constantRun', module, at, ran: { module: declaring, item } });
    }
    if (isBody && node.kind === 'FunctionDeclaration') {
      checker.checkItem(declaring, item);
      // What the item's calls instantiate, and the constant's own, whose checks the modules run last.
      checker.checkNoted(declaring);
      checker.checkNoted(module);
    }
    return !(
      isMistakenText(textMistakesIn(checker, declaring), item) ||
      checker.entries
        .notesReached()
        .some((note) => note.kind === 'diagnostic' && isError(note.diagnostic))
    );
  };
  return {
    named: (declaring, node) => isClean(declaring, node, false),
    read: (declaring, node) => isClean(declaring, node, true),
  };
}
