/**
 * A program's checker, made once per program (incremental-checking.md): the one place one is made.
 * An app asks compiler/compile.ts `checkerOf`, which gives it the evaluator of its program's
 * constants' calls (`Program.sideRunner`), so every app checks a program alike whoever asks first;
 * dependency-cruiser keeps this module to compile.ts and tests.
 *
 * A program may be given another it starts from (`startFrom`), so many programs over one std check
 * it once: whoever makes its checker first, it takes over what the other's checked. The other keeps
 * its own entries and gains none, so what one program checks never reaches another.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Program } from '../../../program/program.ts';
import type { Checker } from '../../check.ts';
import { type CheckerOptions, ProgramChecker } from './program-checker.ts';

/** Each program's checker, with what made its evaluator, which every later ask is held to. */
const checkers = new WeakMap<
  Program,
  { readonly checker: ProgramChecker; readonly evaluatorOf: CheckerOptions['evaluatorOf'] }
>();

/** The program each program starts from, asked for only as its checker is made. */
const starts = new WeakMap<Program, () => Program>();

/**
 * Has `program`'s checker take over what the checker of the program `from` gives holds, where it is
 * made with no `previous`.
 */
export function startFrom(program: Program, from: () => Program): void {
  starts.set(program, from);
}

/** What the checker of a program is made with, the first time it is asked for. */
export interface CheckProgramOptions {
  /**
   * An earlier snapshot, whose checker's entries this one takes over, if that checker was made,
   * wherever what they read answers alike (incremental-checking.md §1). One made with another
   * `evaluatorOf` gives none: what it holds of constants' calls is its evaluator's answer.
   */
  readonly previous?: Program | undefined;
  readonly tentative?: CheckerOptions['tentative'];
  readonly observe?: CheckerOptions['observe'];
  /**
   * How the app computes constants' calls (constant-evaluator.ts): what the checker's answers
   * depend on, so asking again with another one is a broken invariant, never a checker answering
   * as the one first made does.
   */
  readonly evaluatorOf?: CheckerOptions['evaluatorOf'];
}

/** The checker of `program`, made once: every checker of one program answers alike. */
export function checkProgram(
  program: Program,
  { previous, tentative, observe, evaluatorOf }: CheckProgramOptions = {},
): Checker {
  const made = memo(checkers, program, () => {
    if (program.sideRunner !== undefined && evaluatorOf === undefined) {
      unreachable("A program with a side runner is checked through compile.ts's `checkerOf`.");
    }
    const options = {
      ...takenOver(program, { previous, tentative, evaluatorOf }),
      observe,
      evaluatorOf,
    };
    return { checker: new ProgramChecker(program, options), evaluatorOf };
  });
  if (evaluatorOf !== undefined && made.evaluatorOf !== evaluatorOf) {
    unreachable("A program's checker was made with another constant evaluator than this one.");
  }
  return made.checker;
}

/** The checker `program`'s takes over from, and whether that one keeps its own previous. */
function takenOver(
  program: Program,
  { previous, tentative, evaluatorOf }: Omit<CheckProgramOptions, 'observe'>,
): Pick<CheckerOptions, 'previous' | 'tentative'> {
  const madeAlike = (other: Program | undefined) => {
    const made = other && checkers.get(other);
    return made?.evaluatorOf === evaluatorOf ? made?.checker : undefined;
  };
  const start = previous === undefined ? starts.get(program)?.() : undefined;
  return start === undefined
    ? { previous: madeAlike(previous), tentative }
    : { previous: madeAlike(start), tentative: true };
}
