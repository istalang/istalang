/**
 * The seam through which the checker computes a top-level constant's call of a function (§5.1;
 * orm-foundations design §2, §4): the closed instance called and its arguments' forms in, the
 * result's form or why there is none out. The checker owns it and asks it lazily, once per
 * constant, while it checks; an app implements it (lowering the instance into a side program and
 * running it) and hands it in where it makes a program's checker (`checkProgram`). A checker made
 * without one reports each such call as needing one, never a partial value.
 *
 * A failure is a run's (`RunFailure`, the one shape the runtime ends with), or the evaluator's own:
 * a result no form can hold, such as a lambda the call made, whose code lives in the run alone.
 */

import type { RunFailure } from '../../../../../foundation/language/run-failure.ts';
import type { Entries } from '../../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import type { Checker } from '../../../check.ts';
import type { CheckerNote } from '../../../contexts/context.ts';
import type { FunctionInstance } from '../../calls/witness-closing/index.ts';
import type { ConstantForm } from './constant-form.ts';

/** Why a constant's call gives no form: its run failed, or its result can't be a form. */
export type ConstantFailure =
  | RunFailure
  | { readonly kind: 'unconvertible'; readonly what: string };

/**
 * What evaluating a constant's call gives: the result's form, why there is none, or that what it
 * reaches holds a mistake checking reports where it is, so it didn't run and reports nothing more.
 */
export type ConstantEvaluation =
  | { readonly form: ConstantForm }
  | { readonly failure: ConstantFailure }
  | { readonly reachesMistake: true };

/**
 * Whether everything checked while computing the constant so far, the bodies lowering the call
 * checked among it, holds no error, nor does the text of the item `node`, of `module`, stands in:
 * what lowering asks of all it reaches, since only it knows every function the call reaches.
 */
export interface CheckedClean {
  /** Asked before a declaration is named by its key. */
  readonly named: (module: ModuleId, node: SyntaxNode) => boolean;
  /** Asked as the body of `node` is read, before it is written; a function's item is checked first. */
  readonly read: (module: ModuleId, node: SyntaxNode) => boolean;
}

/** Computes a constant's call of a function at build time. */
export interface ConstantEvaluator {
  /**
   * What calling `instance`, closed, with `args`, one per parameter in order, gives; nothing run
   * where `checkedClean` says what the lowered call reaches holds a mistake.
   */
  readonly evaluate: (
    instance: FunctionInstance,
    args: readonly ConstantForm[],
    checkedClean: CheckedClean,
  ) => ConstantEvaluation;
}

/**
 * How an app makes the evaluator of a program's checker, as that checker is made, given it and its
 * revision's entries: what an evaluator keeps from one snapshot to the next is a table of them, so
 * it lives as every result of checking does, taken over by the next snapshot or let go of
 * (incremental-checking.md §1), never in a memo of the evaluator's own.
 */
export type ConstantEvaluatorOf = (
  checker: Checker,
  entries: Pick<Entries<CheckerNote>, 'table'>,
) => ConstantEvaluator;
