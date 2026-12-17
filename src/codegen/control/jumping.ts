/**
 * An entry's body jumping through `pc` (docs/arch/codegen.md, "Control"): what an entry on its frame
 * record is, since a parked frame resumes by position, and an entry whose control flow no blocks
 * and loops can say (definition/analysis/cfg.ts, `reducible`).
 *
 * - **Cases only where lines go:** `for (;;) switch (pc)` with a case at each position an edge goes
 *   to through `pc`, recorded as lines are printed, so the lines come before the cases are placed;
 *   an entry with none is straight-line code.
 * - **Falling through is no jump:** finishing a line goes to the next instruction's.
 * - **A parked frame resumes** at a case of its own past every instruction's, which takes the
 *   decision and falls into the instruction after the `park`.
 * - **Every park leaves through one case** past the resume cases, which saves the registers and
 *   returns: an entry's code grows with its parks plus its registers, never their product. A save
 *   at each park made a function awaiting 600 calls 27 MB of code, past the branch range of V8's
 *   arm64 baseline compiler, which aborted the process.
 */

import { endsBlock, operandsOf } from '../../definition/instructions/instruction.ts';
import type { CodeFunction } from '../../definition/tables/functions.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { literal } from '../literal.ts';
import { type BodyLine, branchOver, type Edges, type LinePrinter } from './edges.ts';

/** `entry`'s body jumping through `pc`, its frame's resume cases included where it runs `onFrames`. */
export function jumpingBody(
  entry: CodeFunction,
  printer: LinePrinter,
  onFrames: boolean,
): readonly BodyLine[] {
  const jumps = new Set<number>();
  const parking = parkingCaseOf(entry);
  const edgesBefore = (next: number) => jumpingEdges(jumps, next, parking);
  const printed = entry.instructions.map((instruction, at) => ({
    text: printer.line(instruction, at, edgesBefore(at + 1)),
    resume:
      instruction.kind === 'park'
        ? { at: resumeCaseOf(entry, at), text: printer.resumed(instruction, edgesBefore(at + 1)) }
        : undefined,
  }));
  requireCases(entry, jumps);
  const jumping = jumps.size > 0 || onFrames;
  const lines: BodyLine[] = [];
  const line = (text: string, at = -1) => lines.push({ text, at });
  if (jumping) {
    line(
      onFrames
        ? `  let pc = frame.parkedAt === undefined ? 0 : ${resumeCaseOf(entry, 0)} + frame.parkedAt;`
        : '  let pc = 0;',
    );
    line('  for (;;) switch (pc) {');
    line('  case 0:');
  }
  printed.forEach(({ text, resume }, at) => {
    if (jumping && at > 0 && jumps.has(at)) {
      line(`  case ${at}:`);
    }
    line(`    ${text}`, at);
    if (resume !== undefined) {
      line(`  case ${resume.at}:`);
      line(`    ${resume.text}`, at);
    }
  });
  if (jumps.has(parking)) {
    line(`  case ${parking}:`);
    line(`    ${printer.parking()}`);
  }
  const last = entry.instructions.at(-1);
  if (jumping) {
    line('  }');
  } else if (last !== undefined && !endsBlock(last)) {
    line('  throw unreachableHere();');
  }
  return lines;
}

/**
 * The edges of the line ending before `next`, each going through `pc` and recorded in `jumps`, so
 * the entry places a case there; a park's through the `parking` case.
 */
function jumpingEdges(jumps: Set<number>, next: number, parking: number): Edges {
  const away = (target: number) => {
    jumps.add(target);
    return `pc = ${target}; continue;`;
  };
  const to = (target: number) => (target === next ? '' : away(target));
  return {
    to,
    away,
    parked: () => away(parking),
    branch: (condition, whenTrue, whenFalse) => {
      if (whenTrue === next || whenFalse === next) {
        return branchOver(to, condition, whenTrue, whenFalse);
      }
      to(whenTrue);
      to(whenFalse);
      return `pc = ${condition} ? ${whenTrue} : ${whenFalse}; continue;`;
    },
    dispatch: (position, targets, otherwise) => {
      for (const target of otherwise === undefined ? targets : [...targets, otherwise]) {
        jumps.add(target);
      }
      const target = `${literal(targets)}[${position}]`;
      return otherwise === undefined
        ? `pc = ${target}; if (pc === undefined) { throw unreachableHere(); } continue;`
        : `pc = ${target} ?? ${otherwise}; continue;`;
    },
  };
}

/**
 * The case a frame parked at the `park` at `at` resumes at: one of its own past every
 * instruction's, which takes the decision, then falls into the instruction after the `park`.
 */
function resumeCaseOf(entry: CodeFunction, at: number): number {
  return entry.instructions.length + at;
}

/** The case every park leaves through, past every resume case. */
function parkingCaseOf(entry: CodeFunction): number {
  return resumeCaseOf(entry, entry.instructions.length);
}

/**
 * Refuses a body where an instruction's label (`operandsOf`) is no case and not the next
 * instruction, which it falls into: control would loop in its `switch` forever, finding no case.
 */
function requireCases(entry: CodeFunction, jumps: ReadonlySet<number>): void {
  entry.instructions.forEach((instruction, at) => {
    const missing = operandsOf(instruction).labels.filter(
      (label) => label !== at + 1 && !jumps.has(label),
    );
    if (missing.length > 0) {
      unreachable(`Instruction ${at} goes to ${missing.join(', ')}, which no case is.`);
    }
  });
}
