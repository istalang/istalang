/**
 * A program's debug information (docs/arch/codegen.md, "Traces"): what only traces, where an
 * instance waits and messages read, kept with the compiled code, which a debug build has and a
 * release build lacks as a whole (§12), so the run tells the two apart by one check.
 *
 * - **Lines** say which frame each line of the program's body shows: its entry and instruction,
 *   and whether it stands at a call, decided as the code is emitted. A line no frame shows, a
 *   widened function value's (§8.1), the language's own machinery's (`untraced`, §12) or a
 *   `rebound` handing its call over (§18), says none.
 * - **Sources** name each function, give the offsets its frames are located at, the entry's, then
 *   each instruction's, and where its body begins; each module's line starts turn an offset into
 *   a line and a column.
 * - Plain data, so a built module writes it as JSON (codegen/build/built-module.ts).
 * - Shared by the code that writes it and the run that reads it, as the calling convention is, so
 *   it imports types alone.
 */

import type { CodeFunction } from '../definition/tables/functions.ts';
import type { Definition } from '../definition/tables/index.ts';

/** The frame a line shows: its entry, its instruction, and whether that is a call (1) or not (0). */
export type LineFrame = readonly [entry: number, instruction: number, calling: 0 | 1];

/**
 * A function's name, where its entry and each of its instructions stand in its module, and the
 * instruction its body begins at, past its last default's (§6.1).
 */
interface FunctionSource {
  readonly name: string;
  readonly offset: number;
  readonly offsets: readonly number[];
  readonly bodyStart: number;
}

export interface ProgramDebug {
  /** By each line of the program's body, the frame it shows; null where none does. */
  readonly lines: readonly (LineFrame | null)[];
  /** By function. */
  readonly functions: readonly FunctionSource[];
  /** By module: the offset each of its lines starts at. */
  readonly lineStarts: readonly (readonly number[])[];
}

/** The frame instruction `pc` of `entry`, function `index`, shows on its line; null for none. */
export function lineFrameOf(entry: CodeFunction, index: number, pc: number): LineFrame | null {
  const instruction = entry.instructions[pc];
  if (
    entry.wrapping === true ||
    entry.untraced === true ||
    instruction === undefined ||
    instruction.kind === 'rebound'
  ) {
    return null;
  }
  return [index, pc, instruction.kind === 'call' ? 1 : 0];
}

/** Each function's source and each module's line starts, of `definition`. */
export function sourcesOf(
  definition: Pick<Definition, 'functions' | 'modules'>,
): Omit<ProgramDebug, 'lines'> {
  return {
    functions: definition.functions.map((entry) => ({
      name: entry.name,
      offset: entry.span.start,
      offsets: entry.kind === 'code' ? entry.spans.map(({ start }) => start) : [],
      bodyStart: entry.kind === 'code' ? bodyStart(entry) : 0,
    })),
    lineStarts: definition.modules.map(({ lineStarts }) => lineStarts),
  };
}

/** Where `entry`'s body begins: past its last default's, or at its start without one. */
function bodyStart(entry: CodeFunction): number {
  const last = entry.instructions.findLast((each) => each.kind === 'given');
  return last?.kind === 'given' ? last.target + 1 : 0;
}
