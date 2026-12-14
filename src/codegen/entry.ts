/**
 * One code entry as one JavaScript function (docs/arch/codegen.md).
 *
 * - **On a frame record** (calling-convention.ts `runsOnFrames`), an entry is `f<i>(frame)`: it
 *   loads its registers from the record, runs from the start or from the `park` it stands at
 *   (`frame.parkedAt`, an IR label), and at a `park` saves every register and its label and returns, so a suspended frame is data the run keeps, spills and restores. Any other
 *   entry is a plain function, `f<i>(...parameters, closure)`, its registers locals.
 * - **Control** goes through `pc` and a `switch` only where the entry jumps, a case at each
 *   position a line goes to (instructions/index.ts `goTo`), so its lines are emitted before its
 *   cases are placed; a parked frame resumes at a case of its own past every instruction's, which
 *   takes the decision and falls into the instruction after the `park`.
 * - **One instruction per line**, so a frame on the JS stack names its instruction by its line
 *   (`lines`), which traces read.
 * - **A shared entry** reading its dictionary takes it from its closure as it enters
 *   (dictionaries.ts).
 * - **A panic unwinding** through an entry holding counted values, or lends open, has it let go of
 *   them and end those lends unchecked, which the run does only where it passes the panic over
 *   (`unwound`, a termination's disposal).
 */

import { emptyBefore } from '../definition/analysis/empty-registers.ts';
import { owningIn } from '../definition/analysis/forward.ts';
import { endsBlock, operandsOf } from '../definition/instructions/instruction.ts';
import { unreachable } from '../foundation/structures/unreachable.ts';
import { dictionaryPrologue } from './dictionaries.ts';
import {
  type EntryScope,
  emitInstruction,
  parkResumeOf,
  resumeCasesFrom,
  resumed,
} from './instructions/index.ts';
import { register } from './literal.ts';
import { unwindingOf } from './unwinding.ts';

/** An entry's function text, its lines, and the instruction each line is, by its position. */
export interface EmittedEntry {
  readonly lines: readonly string[];
  /** The instruction each line runs, by the line's position in `lines`; -1 for no instruction. */
  readonly instructions: readonly number[];
}

/** The function of the entry `scope` describes. */
export function emitEntry(
  scope: Omit<EntryScope, 'jumps' | 'owning' | 'emptyBefore' | 'unwinding'>,
): EmittedEntry {
  const { entry, onFrames } = scope;
  const owning = owningIn(entry, scope.types);
  const full: EntryScope = {
    ...scope,
    jumps: new Set(),
    owning,
    emptyBefore: emptyBefore(entry, owning),
    unwinding: unwindingOf(entry, owning),
  };
  const emitted = entry.instructions.map((instruction, pc) => ({
    text: emitInstruction(full, instruction, pc),
    resume:
      instruction.kind === 'park'
        ? { at: parkResumeOf(entry, pc), text: resumed(full, instruction, pc) }
        : undefined,
  }));
  requireCases(full);
  const jumps = full.jumps.size > 0 || onFrames;
  const lines: string[] = [];
  const instructions: number[] = [];
  const line = (text: string, at = -1) => {
    lines.push(text);
    instructions.push(at);
  };
  for (const opening of openingLines(scope)) {
    line(opening);
  }
  const counted = full.unwinding.unwound.map(register);
  if (counted.length > 0) {
    line('  try {');
  }
  if (jumps) {
    line(
      onFrames
        ? `  let pc = frame.parkedAt === undefined ? 0 : ${resumeCasesFrom(entry)} + frame.parkedAt;`
        : '  let pc = 0;',
    );
    line('  for (;;) switch (pc) {');
    line('  case 0:');
  }
  emitted.forEach(({ text, resume }, pc) => {
    if (jumps && pc > 0 && full.jumps.has(pc)) {
      line(`  case ${pc}:`);
    }
    line(`    ${text}`, pc);
    if (resume !== undefined) {
      line(`  case ${resume.at}:`);
      line(`    ${resume.text}`, pc);
    }
  });
  if (jumps) {
    line('  }');
  } else if (!endsBlock(entry.instructions.at(-1) ?? ({ kind: 'return' } as never))) {
    line('  throw unreachableHere();');
  }
  if (counted.length > 0) {
    line(`  } catch (error) { unwound(error, ${counted.join(', ')}); throw error; }`);
  }
  line('}');
  return { lines, instructions };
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
}: Pick<EntryScope, 'entry' | 'index' | 'onFrames'>): string[] {
  const registers = entry.registers.map((_, each) => register(each));
  const parameters = entry.parameters.length;
  const lines: string[] = [];
  if (onFrames) {
    lines.push(`function f${index}(frame) {`, '  const cl = frame.closure;');
    if (registers.length > 0) {
      lines.push(`  let [${registers.join(', ')}] = frame.registers;`);
    }
  } else {
    const arguments_ = registers.slice(0, parameters);
    lines.push(`function f${index}(${[...arguments_, 'cl'].join(', ')}) {`);
    const captured = Array.from(
      { length: entry.captures },
      (_, at) => `${register(parameters + at)} = cl.captures[${at}]`,
    );
    const declared = [...captured, ...registers.slice(parameters + entry.captures)];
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

/**
 * Refuses an emitted entry where an instruction's label (`operandsOf`) is no case and not the next
 * instruction, which it falls into: control would loop in its `switch` forever, finding no case.
 */
function requireCases({ entry, jumps }: EntryScope): void {
  entry.instructions.forEach((instruction, at) => {
    const missing = operandsOf(instruction).labels.filter(
      (label) => label !== at + 1 && !jumps.has(label),
    );
    if (missing.length > 0) {
      unreachable(`Instruction ${at} goes to ${missing.join(', ')}, which no case is.`);
    }
  });
}
