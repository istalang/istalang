/**
 * A program's code as the run takes it: one function instantiating its entries over a run, made
 * once per program, so every run of it, an instance's, a rerun's or a snapshot's read-back, pays
 * nothing to compile it. A built module writes it as a function (codegen/build/built-module.ts); a
 * host in process makes it from the emitted text (in-process.ts).
 */

import type { ProgramLines } from '../../../codegen/emit.ts';
import type { Run } from '../run.ts';

/** What instantiates a program over a run: its entries, and the site its traces start at. */
export type Instantiator = (rt: Run) => {
  readonly site: Error;
  readonly entries: readonly ((...parameters: never[]) => unknown)[];
};

/**
 * A program's code: its instantiator, and the instruction each line of its body runs, which a
 * release build, minified, doesn't map.
 */
export interface CompiledProgram {
  readonly instantiate: Instantiator;
  readonly lines?: ProgramLines;
}
