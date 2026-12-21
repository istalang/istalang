/**
 * A program's checker, made once per program (incremental-checking.md): the one place one is made.
 * An app asks compiler/compile.ts `checkerOf`, which gives it the evaluator of its program's
 * constants' calls (`Program.sideRunner`), so every app checks a program alike whoever asks first;
 * dependency-cruiser keeps this module to compile.ts and tests.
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

/** What the checker of a program is made with, the first time it is asked for. */
export interface CheckProgramOptions {
  /**
   * An earlier snapshot, whose checker's entries this one takes over, if that checker was made,
   * wherever what they read answers alike (incremental-checking.md §1).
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
    const before = previous === undefined ? undefined : checkers.get(previous)?.checker;
    const options = { previous: before, tentative, observe, evaluatorOf };
    return { checker: new ProgramChecker(program, options), evaluatorOf };
  });
  if (evaluatorOf !== undefined && made.evaluatorOf !== evaluatorOf) {
    unreachable("A program's checker was made with another constant evaluator than this one.");
  }
  return made.checker;
}
