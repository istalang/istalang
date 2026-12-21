/**
 * A side program lowered (definition/runs/side-programs.ts): the closed calls a build runs, each a
 * start of its own (synthesized/side-programs/side-calls.ts), in a Definition beside the program's,
 * never into it, over the tables and the worklist every lowering shares (lower.ts): the interface's
 * leaves (described-program.ts) and a constant's call (constant-evaluator.ts).
 *
 * - The request is made over the side program's own lowering, which lays out the types its
 *   arguments are written as.
 * - That lowering is handed back with the program: what the run gives is read back through the
 *   tables that wrote it (result-forms.ts).
 */

import type { SideProgram } from '../../../../definition/runs/side-programs.ts';
import type { Checker } from '../../../checker/check.ts';
import type { Lowering } from '../../context.ts';
import { type LoweringOptions, lowerReached, tablesOf } from '../../lower.ts';
import { listSideCalls, type SideRequest } from './side-calls.ts';

/** A side program, with the lowering that wrote it. */
export interface LoweredSide {
  readonly program: SideProgram;
  readonly lowering: Lowering;
}

/** The side program running the calls `requestOf` asks for, each a start of its own. */
export function lowerSideProgram(
  checker: Checker,
  requestOf: (lowering: Lowering) => SideRequest,
  options: LoweringOptions = {},
): LoweredSide {
  const tables = tablesOf(checker, false, options);
  const lowering = { checker, tables };
  const keys = listSideCalls(lowering, requestOf(lowering));
  lowerReached(checker, tables);
  return { program: { definition: tables.finish({ kind: 'program' }), keys }, lowering };
}
