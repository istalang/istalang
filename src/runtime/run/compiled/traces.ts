/**
 * Traces of compiled code, read off the JavaScript stack (§12), so nothing is paid for them
 * until a panic or a native asks.
 *
 * - Each instruction is one line of the program's code (codegen/entry.ts), and the code says
 *   which frame each line shows, so a frame of the program names an instruction by its line; frames elsewhere (the run, natives, a host) are passed over. Where the program's
 *   frames show, and how far their lines moved, comes from `site`, an `Error` made on a known line.
 * - A frame stands in its prologue before its body begins: past the default its last `given`
 *   skips (functions/frame-variables.ts), so a default's trace starts at its caller.
 * - A frame on a frame record shows only from where it last resumed, so after a wait the stack
 *   holds nothing of what awaits it: the calls parked on the outermost one's future, then on
 *   theirs, follow it, each standing at its `park` (`awaiting`, executions.ts `awaitChain`).
 * - A frame standing at its `rebound` handed its call over to the function bound to its slot
 *   (§18), whose frames stand for it, a `wrapping` entry only converts a widened function value's
 *   arguments and result (§8.1), and an `untraced` one is the language's own machinery
 *   (`FunctionDefinition.untraced`): none shows (codegen/program-debug.ts `lineFrameOf`).
 * - A panic is a thrown `Panic`, or a host limit `panicOf` names (a stack overflow is the recursion
 *   panic); anything else thrown is a bug. A run's failure says which panic it was (`failureOf`):
 *   one out of fuel (`OutOfFuel`) or refusing a capability (`CapabilityRefused`) is its own variant.
 * - The recursion panic's trace starts at the call that nested too deep, the innermost frame
 *   standing at a `call`: the host's stack runs out anywhere in the cycle, a runtime helper an
 *   instruction calls included, so its innermost frame alone would depend on the stack's depth when
 *   the run began, which a segment run again doesn't share (§18).
 * - Traces are printed here alone, whatever keeps the frames, so a trace reads the same wherever
 *   it is printed: one line per frame, innermost first, naming the function and its source
 *   location. A runtime has no source text, so a location comes from an offset and its module's
 *   line starts (docs/arch/definition.md, "Types and locations"); lines and columns count from 1,
 *   as editors show them.
 * - What a trace reads of the program is its code's debug information (codegen/program-debug.ts):
 *   which frame each line shows, names, offsets and line starts. A release build keeps none, so its
 *   traces are empty (§12), and the stack is never read for one; a location it still names is its
 *   module's.
 */

import type { ProgramDebug } from '../../../codegen/program-debug.ts';
import type { Label } from '../../../definition/operands.ts';
import type { RunTables } from '../../../definition/run/run-tables.ts';
import { failureMessage } from '../../../foundation/language/failure-messages.ts';
import type { RunFailure } from '../../../foundation/language/run-failure.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { positionIn } from '../../../foundation/text/line-map.ts';
import { locationText } from '../../../foundation/text/locations.ts';
import { exhaustsStack, panicOf, wholeStack } from '../../natives/panic.ts';
import { OutOfFuel } from '../executions/out-of-fuel.ts';
import { CapabilityRefused } from '../executions/refused-capabilities.ts';

/**
 * A stack frame's location: where it is, then its line and column. It starts where a word does:
 * tried from every character, a long path is read again from each, at every error made.
 */
const frameLocation = /(?:^|[\s(@])(?<where>[^\s(@]+):(?<line>\d+):\d+\)?\s*$/u;

/** The line of the program's code `site` is made on (codegen/emit.ts). */
const siteLine = 2;

/** What tracing reads of a program: its tables' modules and functions, and its debug information. */
export interface Traced {
  readonly tables: Pick<RunTables, 'modules' | 'functions'>;
  readonly debug: ProgramDebug | undefined;
}

/** A frame parked at a `park`, as a trace reads it: its function and the label it stands at. */
export interface ParkedFrame {
  readonly function: number;
  readonly parkedAt: Label | undefined;
}

/**
 * The frames awaiting the outermost call `unwinding` escaped, else the outermost call running now,
 * innermost first (executions.ts `awaitChain`).
 */
export type AwaitChain = (unwinding?: unknown) => readonly ParkedFrame[];

export class Traces {
  readonly #program: Traced;
  readonly #awaitChain: AwaitChain;
  readonly #where: string | undefined;
  readonly #shift: number;

  constructor(program: Traced, awaitChain: AwaitChain, site: Error) {
    this.#program = program;
    this.#awaitChain = awaitChain;
    const [located] = locations(site.stack);
    this.#where = located?.where;
    this.#shift = located === undefined ? 0 : located.line - siteLine;
  }

  /** The failure the panic `error` is, its trace read off its stack; anything else is a bug, rethrown. */
  failureOf(error: unknown): RunFailure {
    const panic = panicOf(error);
    if (panic === undefined) {
      throw error;
    }
    const trace = panic.trace ?? this.#traceOf(panic, error);
    if (panic instanceof OutOfFuel) {
      return { kind: 'outOfFuel', trace };
    }
    return panic instanceof CapabilityRefused
      ? { kind: 'refused', capability: panic.capability, trace }
      : { kind: 'panicked', message: panic.message, trace };
  }

  /** The panic `error` is, as its message and trace (`failureOf`). */
  panicOf(error: unknown): { readonly message: string; readonly trace: string } {
    const failure = this.failureOf(error);
    return { message: failureMessage(failure), trace: failure.trace };
  }

  /** Where every running frame is, innermost first, as an `Error`'s `trace` reads (§12). */
  here(): string {
    return traceText(this.#program, this.#running());
  }

  /** The trace of the code a default gives its value to: `here` without a frame in its prologue. */
  callerHere(): string {
    return callerTraceText(this.#program, this.#running());
  }

  /** The name of function `index` messages call it by; `fallback` where the build keeps none. */
  nameOf(index: number, fallback: string): string {
    return this.#program.debug?.functions[index]?.name ?? fallback;
  }

  /**
   * The program's running frames, innermost first, then those awaiting them; none read where the
   * code maps no lines.
   */
  #running(): readonly TracedFrame[] {
    return this.#program.debug === undefined
      ? []
      : [
          ...this.#located(wholeStack('the stack, read for a trace')).map(({ frame }) => frame),
          ...this.#awaiting(),
        ];
  }

  /**
   * The frames awaiting the outermost call `unwinding` escaped, or running now, as a trace names
   * them; none walked where the build keeps no names (§12).
   */
  #awaiting(unwinding?: unknown): readonly TracedFrame[] {
    return parkedFramesOf(this.#program, () => this.#awaitChain(unwinding));
  }

  /** The trace of `panic`, thrown as `error`, read off the stack it was made on. */
  #traceOf(panic: Error, error: unknown): string {
    const cause = panic.cause instanceof Error ? panic.cause : panic;
    const located = this.#located(cause.stack);
    const call = exhaustsStack(cause) ? located.findIndex(({ calling }) => calling) : -1;
    const frames = (call < 0 ? located : located.slice(call)).map(({ frame }) => frame);
    return traceText(this.#program, [...frames, ...this.#awaiting(error)]);
  }

  /** The program's frames of `stack`, innermost first, each with whether it stands at a `call`. */
  #located(stack: string | undefined): LocatedFrame[] {
    return locations(stack).flatMap(({ where, line }) => {
      const located = where === this.#where ? this.#frameAt(line - this.#shift) : undefined;
      return located === undefined ? [] : [located];
    });
  }

  /** The frame standing at program line `line` (1-based), if it shows. */
  #frameAt(line: number): LocatedFrame | undefined {
    const shown = this.#program.debug?.lines[line - 1];
    if (shown === undefined || shown === null) {
      return undefined;
    }
    const [index, pc, calling] = shown;
    const frame = tracedFrameOf(this.#program, index, pc);
    return frame === undefined ? undefined : { frame, calling: calling === 1 };
  }
}

/**
 * Function `index` standing at instruction `pc`, as a trace names it; none where the build keeps
 * no names.
 */
function tracedFrameOf(program: Traced, index: number, pc: number): TracedFrame | undefined {
  const source = program.debug?.functions[index];
  const at = instructionAt(program, index, pc);
  return source === undefined || at?.offset === undefined
    ? undefined
    : { name: source.name, ...at, offset: at.offset, inPrologue: pc < source.bodyStart };
}

/** A frame parked at a `park`, as a trace names it; none before it first parks. */
export function parkedFrameOf(program: Traced, parked: ParkedFrame): TracedFrame | undefined {
  return parked.parkedAt === undefined
    ? undefined
    : tracedFrameOf(program, parked.function, parked.parkedAt);
}

/**
 * The frames `parked` gives, as a trace names them; none, and `parked` never read, where the build
 * keeps no names (§12).
 */
export function parkedFramesOf(
  program: Traced,
  parked: () => readonly ParkedFrame[],
): readonly TracedFrame[] {
  return program.debug === undefined
    ? []
    : parked().flatMap((each) => {
        const frame = parkedFrameOf(program, each);
        return frame === undefined ? [] : [frame];
      });
}

/** Where instruction `pc` of code entry `index` stands, as `locationOf` says it. */
export function instructionLocation(program: Traced, index: number, pc: number): string {
  const at =
    instructionAt(program, index, pc) ?? unreachable(`Entry ${String(index)} is no code entry.`);
  return locationOf(program, at.module, at.offset);
}

/**
 * The module of code entry `index` and the offset of its instruction `pc`, its function's own where
 * the instruction has none; none where the build keeps no offsets, or `index` is no code entry.
 */
function instructionAt(
  { tables, debug }: Traced,
  index: number,
  pc: number,
): { readonly module: number; readonly offset: number | undefined } | undefined {
  const entry = tables.functions[index];
  if (entry?.kind !== 'code') {
    return undefined;
  }
  const source = debug?.functions[index];
  return { module: entry.module, offset: source && (source.offsets[pc] ?? source.offset) };
}

/** A program frame on the JS stack, and whether it stands at a `call`. */
interface LocatedFrame {
  readonly frame: TracedFrame;
  readonly calling: boolean;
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
  /** The offset in its module's source of the instruction it is at. */
  readonly offset: number;
  /** Whether it is computing a default, before its body begins (§6.1). */
  readonly inPrologue: boolean;
}

/** The trace of `frames`, innermost first. */
export function traceText(program: Traced, frames: readonly TracedFrame[]): string {
  return frames
    .map((frame) => `at ${frame.name} (${locationOf(program, frame.module, frame.offset)})`)
    .join('\n');
}

/**
 * The trace of the code a default gives its value to (§5.2, §12): `frames` without the innermost
 * while it computes a default in its prologue, so the call or literal leaving the default out is
 * the trace's first frame; any other innermost frame is kept.
 */
function callerTraceText(program: Traced, frames: readonly TracedFrame[]): string {
  const [innermost, ...callers] = frames;
  return traceText(program, innermost?.inPrologue === true ? callers : frames);
}

/**
 * `module:line:column` of an offset in a module's source; the module alone where the build keeps
 * no line starts.
 */
function locationOf({ tables, debug }: Traced, module: number, offset: number | undefined): string {
  const id = tables.modules[module]?.id ?? '?';
  const lineStarts = debug?.lineStarts[module];
  if (offset === undefined || lineStarts === undefined) {
    return id;
  }
  return locationText(id, positionIn(lineStarts, offset));
}
