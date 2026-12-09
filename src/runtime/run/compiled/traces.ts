/**
 * Traces of compiled code, read off the JavaScript stack (§12), so nothing is paid for them
 * until a panic or a native asks.
 *
 * - Each instruction is one line of the program's code (codegen/entry.ts), and the code says
 *   which entry and instruction each line runs, so a frame of the program names an instruction by
 *   its line; frames elsewhere (the run, natives, a host) are passed over. Where the program's
 *   frames show, and how far their lines moved, comes from `site`, an `Error` made on a known line.
 * - A frame stands in its prologue before its body begins: past the default its last `given`
 *   skips (functions/frame-variables.ts), so a default's trace starts at its caller.
 * - A frame on a frame record shows only from where it last resumed: the stack holds nothing of
 *   what awaited it.
 * - A frame standing at its `rebound` handed its call over to the function bound to its slot
 *   (§18), whose frames stand for it: it runs none of its own code, so it shows none. A `wrapping`
 *   entry, which only converts a widened function value's arguments and result (§8.1), shows
 *   none either: the call is the wrapped function's own.
 * - A panic is a thrown `Panic`, or a host limit `panicOf` names (a stack overflow is the recursion
 *   panic); anything else thrown is a bug.
 * - The recursion panic's trace starts at the call that nested too deep, the innermost frame
 *   standing at a `call`: the host's stack runs out anywhere in the cycle, a runtime helper an
 *   instruction calls included, so its innermost frame alone would depend on the stack's depth when
 *   the run began, which a segment run again doesn't share (§18).
 * - Traces are printed here alone, whatever keeps the frames, so a trace reads the same wherever
 *   it is printed: one line per frame, innermost first, naming the function and its source
 *   location. A runtime has no source text, so a location comes from an offset and its module's
 *   line starts (docs/arch/definition.md, "Types and locations"); lines and columns count from 1,
 *   as editors show them.
 * - A release build keeps no lines, names, spans or line starts (codegen/build/release.ts), so its
 *   traces are empty (§12), and the stack is never read for one; a location it still names is its
 *   module's.
 */

import type { ProgramLines } from '../../../codegen/emit.ts';
import type { CodeFunction } from '../../../definition/tables/functions.ts';
import type { Definition } from '../../../definition/tables/index.ts';
import { positionIn } from '../../../foundation/text/line-map.ts';
import { exhaustsStack, panicOf, wholeStack } from '../../natives/panic.ts';

/** A stack frame's location: where it is, then its line and column. */
const frameLocation = /(?<where>[^\s(@]+):(?<line>\d+):\d+\)?\s*$/u;

/** The line of the program's code `site` is made on (codegen/emit.ts). */
const siteLine = 2;

export class Traces {
  readonly #definition: Definition;
  readonly #lines: ProgramLines | undefined;
  readonly #where: string | undefined;
  readonly #shift: number;

  constructor(definition: Definition, lines: ProgramLines | undefined, site: Error) {
    this.#definition = definition;
    this.#lines = lines;
    const [located] = locations(site.stack);
    this.#where = located?.where;
    this.#shift = located === undefined ? 0 : located.line - siteLine;
  }

  /** The panic `error` is, its trace read off its stack; anything else is a bug, rethrown. */
  panicOf(error: unknown): { readonly message: string; readonly trace: string } {
    const panic = panicOf(error);
    if (panic === undefined) {
      throw error;
    }
    const cause = panic.cause instanceof Error ? panic.cause : panic;
    if (panic.trace !== undefined) {
      return { message: panic.message, trace: panic.trace };
    }
    const located = this.#located(cause.stack);
    const call = exhaustsStack(cause) ? located.findIndex(({ calling }) => calling) : -1;
    const frames = (call < 0 ? located : located.slice(call)).map(({ frame }) => frame);
    return { message: panic.message, trace: traceText(this.#definition, frames) };
  }

  /** Where every running frame is, innermost first, as an `Error`'s `trace` reads (§12). */
  here(): string {
    return traceText(this.#definition, this.#running());
  }

  /** The trace of the code a default gives its value to: `here` without a frame in its prologue. */
  callerHere(): string {
    return callerTraceText(this.#definition, this.#running());
  }

  /** The program's running frames, innermost first; none read where the code maps no lines. */
  #running(): TracedFrame[] {
    return this.#lines === undefined
      ? []
      : this.#located(wholeStack('the stack, read for a trace')).map(({ frame }) => frame);
  }

  /** The program's frames of `stack`, innermost first, each with whether it stands at a `call`. */
  #located(stack: string | undefined): LocatedFrame[] {
    return locations(stack).flatMap(({ where, line }) => {
      const located = where === this.#where ? this.#frameAt(line - this.#shift) : undefined;
      return located === undefined ? [] : [located];
    });
  }

  /** The frame standing at program line `line` (1-based), if it runs an instruction of its own. */
  #frameAt(line: number): LocatedFrame | undefined {
    const [index, pc] = this.#lines?.[line - 1] ?? [];
    const entry = index === undefined ? undefined : this.#definition.functions[index];
    if (entry?.kind !== 'code' || entry.wrapping === true || pc === undefined) {
      return undefined;
    }
    const instruction = entry.instructions[pc];
    const frame = instruction?.kind === 'rebound' ? undefined : tracedFrameOf(entry, pc);
    return frame === undefined ? undefined : { frame, calling: instruction?.kind === 'call' };
  }
}

/** `entry` standing at instruction `pc`, as a trace names it; none where the build keeps no names. */
export function tracedFrameOf(entry: CodeFunction, pc: number): TracedFrame | undefined {
  return entry.name === undefined
    ? undefined
    : {
        name: entry.name,
        module: entry.module,
        offset: entry.instructions[pc]?.span?.start ?? entry.span?.start,
        inPrologue: pc < bodyStart(entry),
      };
}

/** A program frame on the JS stack, and whether it stands at a `call`. */
interface LocatedFrame {
  readonly frame: TracedFrame;
  readonly calling: boolean;
}

/** Where `entry`'s body begins: past its last default's, or at its start without one. */
function bodyStart(entry: CodeFunction): number {
  const last = entry.instructions.findLast((each) => each.kind === 'given');
  return last?.kind === 'given' ? last.target + 1 : 0;
}

/** The location of each frame of `stack`, innermost first. */
function locations(stack: string | undefined): { readonly where: string; readonly line: number }[] {
  return (stack ?? '').split('\n').flatMap((frame) => {
    const groups = frameLocation.exec(frame)?.groups;
    return groups?.where === undefined ? [] : [{ where: groups.where, line: Number(groups.line) }];
  });
}

/** What a trace reads of a frame: its function, where it stands, and whether in its prologue. */
export interface TracedFrame {
  readonly name: string;
  readonly module: number;
  /** The offset in its module's source of the instruction it is at, where the build keeps it. */
  readonly offset: number | undefined;
  /** Whether it is computing a default, before its body begins (§6.1). */
  readonly inPrologue: boolean;
}

/** What locating an offset reads of a program: its modules' line starts. */
type Located = Pick<Definition, 'modules'>;

/** The trace of `frames`, innermost first. */
export function traceText(program: Located, frames: readonly TracedFrame[]): string {
  return frames
    .map((frame) => `at ${frame.name} (${locationOf(program, frame.module, frame.offset)})`)
    .join('\n');
}

/**
 * The trace of the code a default gives its value to (§5.2, §12): `frames` without the innermost
 * while it computes a default in its prologue, so the call or literal leaving the default out is
 * the trace's first frame; any other innermost frame is kept.
 */
function callerTraceText(program: Located, frames: readonly TracedFrame[]): string {
  const [innermost, ...callers] = frames;
  return traceText(program, innermost?.inPrologue === true ? callers : frames);
}

/** `module:line:column` of an offset in a module's source; the module alone where the build keeps no lines. */
export function locationOf(program: Located, module: number, offset: number | undefined): string {
  const { id, lineStarts } = program.modules[module] ?? { id: '?', lineStarts: [0] };
  if (offset === undefined || lineStarts === undefined) {
    return id;
  }
  const { line, column } = positionIn(lineStarts, offset);
  return `${id}:${line + 1}:${column + 1}`;
}
