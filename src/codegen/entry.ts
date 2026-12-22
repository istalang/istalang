/**
 * One code entry as one JavaScript function (docs/arch/codegen.md).
 *
 * - **On a frame record** (calling-convention.ts `runsOnFrames`), an entry is `f<i>(frame)`: it
 *   loads its registers from the record, runs from the start or from the `park` it stands at
 *   (`frame.parkedAt`, an IR label), and at a `park` saves its label, then every register in the
 *   one line all parks leave through, and returns, so a suspended frame is data the run keeps,
 *   spills and restores. Any other
 *   entry is a plain function, `f<i>(...parameters, closure)`, its registers locals.
 * - **Control** is blocks and loops (control/structured/) where the entry's control flow is
 *   reducible and it runs on no frame record; else it jumps through `pc` (control/jumping.ts), as a
 *   parked frame resumes by position.
 * - **One instruction per line**, so a frame on the JS stack names its instruction by its line
 *   (`lines`), which traces read.
 * - **A shared entry** reading its dictionary takes it from its closure as it enters
 *   (dictionaries.ts).
 * - **Fuel** (control/fuel.ts): the entry spends a unit as it starts running, and each instruction a later one
 *   jumps back to spends one as control reaches it.
 * - **A panic unwinding** through an entry holding counted values, or lends open, has it let go of
 *   them and end those lends unchecked, which the run does only where it passes the panic over
 *   (`unwound`, a termination's disposal).
 */

import { controlFlowOf } from '../definition/analysis/cfg.ts';
import { owningIn, registerClassesIn } from '../definition/analysis/forward.ts';
import type { CodeFunction } from '../definition/tables/functions.ts';
import type { BodyLine, LinePrinter } from './control/edges.ts';
import { jumpedBackTo, spendingFuel } from './control/fuel.ts';
import { jumpingBody } from './control/jumping.ts';
import { structuredBody } from './control/structured/index.ts';
import { dictionaryPrologue } from './dictionaries.ts';
import type { EntryScope } from './instructions/entry-scope.ts';
import { emitInstruction, parking, resumed } from './instructions/index.ts';
import { type RegisterNaming, registerNamesOf } from './registers/names.ts';
import { unwindingOf } from './registers/unwinding.ts';

/** An entry's function text, its lines, and the instruction each line is, by its position. */
export interface EmittedEntry {
  readonly lines: readonly string[];
  /** The instruction each line runs, by the line's position in `lines`; -1 for no instruction. */
  readonly instructions: readonly number[];
}

/** What an entry's function is emitted from: its scope, and how its registers are named. */
export type EntrySource = Omit<EntryScope, 'classOf' | 'unwinding' | 'nameOf'> & {
  readonly naming: RegisterNaming;
};

/** The function of the entry `scope` describes, its registers named as `naming` says. */
export function emitEntry({ naming, ...scope }: EntrySource): EmittedEntry {
  const { entry, onFrames } = scope;
  const classOf = registerClassesIn(entry, scope.types);
  const unwinding = unwindingOf(entry, owningIn(entry, scope.types));
  const { nameOf } = registerNamesOf(entry, naming, { onFrames, unwound: unwinding.unwound });
  const full: EntryScope = { ...scope, classOf, unwinding, nameOf };
  const revisited = jumpedBackTo(entry);
  const printer: LinePrinter = {
    line: (instruction, at, edges) => {
      const text = emitInstruction(full, instruction, at, edges);
      return revisited.has(at) ? `${spendingFuel} ${text}` : text;
    },
    resumed: (park, edges) => resumed(full, park, edges),
    parking: () => parking(full),
  };
  const lines: string[] = [];
  const instructions: number[] = [];
  const line = (text: string, at = -1) => {
    lines.push(text);
    instructions.push(at);
  };
  for (const opening of openingLines(full)) {
    line(opening);
  }
  // Registers sharing a name are listed once: the name holds what one of them owns, or nothing.
  const counted = [...new Set(unwinding.unwound.map(nameOf))];
  if (counted.length > 0) {
    line('  try {');
  }
  for (const { text, at } of bodyOf(entry, printer, onFrames)) {
    line(text, at);
  }
  if (counted.length > 0) {
    line(`  } catch (error) { unwound(error, ${counted.join(', ')}); throw error; }`);
  }
  line('}');
  return { lines, instructions };
}

/**
 * `entry`'s body: structured where it runs on no frame record and its control flow allows, nested
 * no deeper than the structured form allows; else jumping through `pc`.
 */
function bodyOf(entry: CodeFunction, printer: LinePrinter, onFrames: boolean): readonly BodyLine[] {
  const flow = controlFlowOf(entry);
  const structured =
    onFrames || !flow.loops.reducible ? undefined : structuredBody(entry, flow, printer);
  return structured ?? jumpingBody(entry, printer, onFrames);
}

/**
 * The lines opening the entry's function: its signature and registers, and, where a function bound
 * to its slot may replace its call, whether the call is a start, taken as it enters, before its
 * prologue may call the function again.
 */
function openingLines({
  entry,
  index,
  onFrames,
  nameOf,
}: Pick<EntryScope, 'entry' | 'index' | 'onFrames' | 'nameOf'>): string[] {
  const registers = entry.registers.map((_, each) => nameOf(each));
  const parameters = entry.parameters.length;
  const lines: string[] = [];
  if (onFrames) {
    lines.push(`function f${index}(frame) {`, `  ${spendingFuel}`, '  const cl = frame.closure;');
    if (registers.length > 0) {
      lines.push(`  let [${registers.join(', ')}] = frame.registers;`);
    }
  } else {
    const arguments_ = registers.slice(0, parameters);
    lines.push(`function f${index}(${[...arguments_, 'cl'].join(', ')}) {`, `  ${spendingFuel}`);
    const captured = Array.from(
      { length: entry.captures.length },
      (_, at) => `${nameOf(parameters + at)} = cl.captures[${at}]`,
    );
    // A name registers share is declared once, and never again where a parameter or capture has it.
    const given = new Set(registers.slice(0, parameters + entry.captures.length));
    const locals = new Set(
      registers.slice(parameters + entry.captures.length).filter((each) => !given.has(each)),
    );
    const declared = [...captured, ...locals];
    if (declared.length > 0) {
      lines.push(`  let ${declared.join(', ')};`);
    }
  }
  lines.push(...dictionaryPrologue(entry));
  if (entry.instructions.some(({ kind }) => kind === 'rebound')) {
    lines.push(
      `  const started = ${onFrames ? 'frame.parkedAt === undefined && ' : ''}startsHere(${index});`,
    );
  }
  return lines;
}
