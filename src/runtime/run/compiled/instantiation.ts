/**
 * A program's code as the run takes it: one function instantiating its entries over a run, made
 * once per program, so every run of it, an instance's, a rerun's or a snapshot's read-back, pays
 * nothing to compile it. A built module writes it as a function (codegen/build/built-module.ts); a
 * host in process makes it from the emitted text (in-process.ts).
 */

import type { ProgramDebug } from '../../../codegen/program-debug.ts';
import type { Run } from '../run.ts';

/**
 * What instantiates a program over a run: its entries, each plain entry's arity (-1 for any other,
 * codegen/calling-convention.ts `plainArityOf`), and the site its traces start at.
 */
export type Instantiator = (rt: Run) => {
  readonly site: Error;
  readonly entries: readonly ((...parameters: never[]) => unknown)[];
  readonly arities: readonly number[];
};

/** A program's code: its instantiator, and its debug information, which a release build lacks. */
export interface CompiledProgram {
  readonly instantiate: Instantiator;
  readonly debug?: ProgramDebug;
}
