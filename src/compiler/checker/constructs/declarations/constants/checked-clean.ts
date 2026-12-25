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
 * - Instantiating what a function runs must end (§8.1), judged before its body is written, over
 *   every function the call has run so far: lowering follows an endless instantiation until the
 *   stack ends. The module check or the build reports the call that grows (expansion/functions.ts).
 * - Only what lowering or a run would break on is asked. The rules over a function's flow (its
 *   lifetimes, its lends) are left to whoever checks or uses the constant, to which the call's code
 *   is noted (`constantRun`): a build uses it with the constant, since it ran (used-code.ts).
 * - The mistake is reported where it is, so the constant calling into it reports nothing more.
 */

import { isError } from '../../../../../foundation/diagnostics/diagnostic.ts';
import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { VariableDeclaration } from '../../../../syntax/statements/index.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import type { CheckerContext, CheckerNote, CheckNote } from '../../../contexts/context.ts';
import type { CheckedClean } from '../../../surface/declared/constants/constant-evaluator.ts';
import { isMistakenText, itemHolding, textMistakesIn } from '../used-code/mistaken-text.ts';

/** What `checker` answers lowering of the entry computing the value of `constant`, of `module`. */
export function checkedCleanOf(
  checker: CheckerContext,
  module: ModuleId,
  constant: VariableDeclaration,
): CheckedClean {
  const run = new Set<SyntaxNode>();
  const instantiated = checker.expansionRun();
  // The constant's own initializer runs too: what it puts into an `any`, a call through it runs.
  instantiated.add([constant]);
  const reached = new ReachedMistakes(checker);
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
      reached.checkNoted([declaring, module]);
      instantiated.add([node]);
    }
    return !(
      instantiated.isEndless() ||
      isMistakenText(textMistakesIn(checker, declaring), item) ||
      reached.any()
    );
  };
  return {
    named: (declaring, node) => isClean(declaring, node, false),
    read: (declaring, node) => isClean(declaring, node, true),
  };
}

/**
 * The errors the entry computing now has reached, and the checks noted there not run yet. Lowering
 * asks after each of a call's many functions, so each entry's notes are taken once.
 */
class ReachedMistakes {
  readonly #checker: CheckerContext;
  /** The errors of the entries it read. */
  readonly #errors: CheckerNote[] = [];
  /** The checks not run yet, by the module they stand in. */
  readonly #checks = new Map<ModuleId, Set<CheckNote>>();
  readonly #ran = new Set<CheckNote>();

  constructor(checker: CheckerContext) {
    this.#checker = checker;
  }

  /** Whether the entry computing now, or one it read, holds an error. */
  any(): boolean {
    this.#take();
    return this.#errors.length > 0 || this.#checker.entries.notesMade().some(isErrorNote);
  }

  /** Runs the checks noted in `modules`, any noted while running them included. */
  checkNoted(modules: readonly ModuleId[]): void {
    const pending = () => {
      this.#take();
      return modules.flatMap((module) => [...(this.#checks.get(module) ?? [])]);
    };
    for (let notes = pending(); notes.length > 0; notes = pending()) {
      for (const note of notes) {
        this.#ran.add(note);
        this.#checks.get(note.module)?.delete(note);
        this.#checker.runNotedCheck(note);
      }
    }
  }

  #take(): void {
    const { entries } = this.#checker;
    const read = entries.newNotesRead();
    this.#errors.push(...read.filter(isErrorNote));
    for (const note of [...entries.notesMade(), ...read]) {
      if (note.kind === 'check' && !this.#ran.has(note)) {
        memo(this.#checks, note.module, () => new Set<CheckNote>()).add(note);
      }
    }
  }
}

function isErrorNote(note: CheckerNote): boolean {
  return note.kind === 'diagnostic' && isError(note.diagnostic);
}
