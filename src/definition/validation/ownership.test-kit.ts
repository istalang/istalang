/**
 * Code the ownership verifier must refuse (ir-first design, "Verification"; plan: "the verifier
 * fails on a dropped or doubled hold"): mutants of a Definition's verified code, each broken one way.
 *
 * - **A dropped let-go:** a register taken out of every let-go, where one of them found it owning
 *   its value on every path and the call can still end from there. Lowering lets go of a register
 *   more than once (each scope's end and the call's), so taking out one let-go alone may leak
 *   nothing.
 * - **A dropped hold:** a `copy` into an owning register some path reaches made a `move`, where its source is borrowed or read again on some
 *   path before anything writes it or lets go of it. A source only let go of later is moved
 *   correctly, as lowering moves one at its last use, so it is no mutant.
 * - **A doubled hold:** such a `copy` made twice into its register. It detours through code appended to
 *   the entry, so no jump target moves.
 * - **An early let-go:** a let-go at a last use made before the last read of its register, or of a
 *   register borrowing from it, in the straight code before it: a read past the last use, or a
 *   borrow outliving its source.
 * - **A disposable let go at its last use:** a let-go of a register whose values may reach a
 *   disposable, marked as a last use's, which holds to its block's end (proposal 25B, rule 3).
 */

import { unreachable } from '../../foundation/structures/unreachable.ts';
import { borrowSources } from '../analysis/borrows.ts';
import { owningIn } from '../analysis/forward.ts';
import { codeEntry } from '../definition.test-kit.ts';
import { type Instruction, operandsOf, successorsOf } from '../instructions/instruction.ts';
import type { Register } from '../operands.ts';
import type { CodeFunction } from '../tables/functions.ts';
import type { Definition } from '../tables/index.ts';
import { reachesDisposable } from '../tables/type-facts.ts';
import type { RunType, TypeReference } from '../tables/types.ts';
import { ownershipIssues, owningBefore } from './ownership.ts';

/**
 * An entry of a borrowed `Bool` parameter, a counted value (a tuple of a `String`), a tuple of it
 * and a plain `Unit`, which owns nothing, running `instructions`: code written by hand for what the
 * verifiers decide of it.
 */
export function handWrittenEntry(instructions: readonly Instruction[]): CodeFunction {
  const value: TypeReference = { kind: 'tuple', elements: [{ kind: 'primitive', name: 'String' }] };
  const registers: CodeFunction['registers'] = [
    { type: { kind: 'primitive', name: 'Bool' }, borrowed: true },
    { type: value, borrowed: false },
    { type: { kind: 'tuple', elements: [value] }, borrowed: false },
    { type: { kind: 'primitive', name: 'Unit' }, borrowed: false },
  ];
  return { ...codeEntry(registers, instructions), parameters: [{ hasDefault: false }] };
}

/** How a mutant breaks the code it was made of. */
type Breakage =
  | 'dropped let-go'
  | 'dropped hold'
  | 'doubled hold'
  | 'early let-go'
  | 'disposable let go at its last use';

export interface Mutant {
  readonly breakage: Breakage;
  readonly code: CodeFunction;
}

type Copy = Extract<Instruction, { kind: 'copy' }>;

type LetGo = Extract<Instruction, { kind: 'letGo' }>;

/** Every mutant of each code entry of `definition` the verifier passes. */
export function brokenMutants(definition: Definition): readonly Mutant[] {
  const { types } = definition;
  return definition.functions.flatMap((code) =>
    code.kind !== 'code' || ownershipIssues(code, types).length > 0
      ? []
      : [
          ...droppedLetGos(code, types),
          ...droppedHolds(code, types),
          ...doubledHolds(code, types),
          ...earlyLetGos(code, types),
          ...disposablesEndedEarly(code, types),
        ],
  );
}

function earlyLetGos(code: CodeFunction, types: readonly RunType[]): Mutant[] {
  const sources = borrowSources(code);
  const targets = jumpTargets(code);
  return letGosOf(code, types).flatMap(({ letGo, pc }) => {
    if (letGo.lastUse !== true) {
      return [];
    }
    const borrowing = (read: Register) =>
      letGo.registers.some(
        (register) => read === register || sources.get(read)?.includes(register) === true,
      );
    for (let at = pc - 1; at >= 0 && !targets.has(at + 1); at -= 1) {
      const instruction = code.instructions[at] as Instruction;
      if (valuesRead(instruction).some(borrowing)) {
        return [
          { breakage: 'early let-go' as const, code: replaced(code, at, [letGo, instruction]) },
        ];
      }
    }
    return [];
  });
}

function disposablesEndedEarly(code: CodeFunction, types: readonly RunType[]): Mutant[] {
  const disposable = (register: Register) => {
    const entry = code.registers[register];
    return entry !== undefined && !entry.borrowed && reachesDisposable(types, entry.type);
  };
  return letGosOf(code, types).flatMap(({ letGo, pc }) =>
    letGo.lastUse !== true && letGo.registers.some(disposable)
      ? [
          {
            breakage: 'disposable let go at its last use' as const,
            code: replaced(code, pc, [{ ...letGo, lastUse: true }]),
          },
        ]
      : [],
  );
}

/**
 * The registers whose values `instruction` reads: none it only lets go of, nor what a `park` keeps
 * as it stands, a value or none (../instructions/effects.ts `kept`).
 */
function valuesRead(instruction: Instruction): readonly Register[] {
  switch (instruction.kind) {
    case 'letGo':
    case 'park':
      return [];
    case 'return':
      return [instruction.value];
    default:
      return operandsOf(instruction).read;
  }
}

/** The `letGo`s of `code` some path reaches, at their positions: the verifier judges no other code. */
function letGosOf(
  code: CodeFunction,
  types: readonly RunType[],
): { readonly letGo: LetGo; readonly pc: number }[] {
  const reached = owningBefore(code, types);
  return code.instructions.flatMap((instruction, pc) =>
    instruction.kind === 'letGo' && reached[pc] !== undefined ? [{ letGo: instruction, pc }] : [],
  );
}

/** The positions some jump of `code` goes to. */
function jumpTargets(code: CodeFunction): ReadonlySet<number> {
  return new Set(code.instructions.flatMap((instruction) => operandsOf(instruction).labels));
}

function droppedLetGos(code: CodeFunction, types: readonly RunType[]): Mutant[] {
  const owning = owningBefore(code, types);
  const registers = new Set(
    code.instructions.flatMap((instruction, pc) =>
      endsFrom(code, pc)
        ? releasedBy(instruction).filter((register) => owning[pc]?.has(register) === true)
        : [],
    ),
  );
  return [...registers].map((register) => ({
    breakage: 'dropped let-go',
    code: withoutLetGo(code, register),
  }));
}

function droppedHolds(code: CodeFunction, types: readonly RunType[]): Mutant[] {
  return copiesOf(code, types).flatMap(({ copy, pc }) =>
    code.registers[copy.src]?.borrowed === true || readAgain(code, pc, copy.src)
      ? [{ breakage: 'dropped hold', code: replaced(code, pc, [{ ...copy, kind: 'move' }]) }]
      : [],
  );
}

function doubledHolds(code: CodeFunction, types: readonly RunType[]): Mutant[] {
  return copiesOf(code, types).map(({ copy, pc }) => ({
    breakage: 'doubled hold',
    code: replaced(code, pc, [copy, copy]),
  }));
}

/**
 * The `copy`s of `code` some path reaches into an owning register: the verifier judges no other
 * code, and a copy of a plain value holds nothing (../analysis/forward.ts `owningIn`).
 */
function copiesOf(
  code: CodeFunction,
  types: readonly RunType[],
): { readonly copy: Copy; readonly pc: number }[] {
  const reached = owningBefore(code, types);
  const owning = owningIn(code, types);
  return code.instructions.flatMap((instruction, pc) =>
    instruction.kind === 'copy' && reached[pc] !== undefined && owning(instruction.dst)
      ? [{ copy: instruction, pc }]
      : [],
  );
}

/**
 * `code` with the instruction at `pc` replaced by `instructions`: in place where it is one, else a
 * jump to them, appended, then back to the instruction after it.
 */
function replaced(
  code: CodeFunction,
  pc: number,
  instructions: readonly [Instruction, ...Instruction[]],
): CodeFunction {
  const [first] = instructions;
  if (instructions.length === 1) {
    return { ...code, instructions: code.instructions.with(pc, first) };
  }
  const span = code.spans[pc] ?? unreachable(`No instruction ${String(pc)}.`);
  const added = [...instructions, { kind: 'jump', target: pc + 1 } as const];
  return {
    ...code,
    instructions: [
      ...code.instructions.with(pc, { kind: 'jump', target: code.instructions.length }),
      ...added,
    ],
    spans: [...code.spans, ...added.map(() => span)],
  };
}

/**
 * Whether some path from past `pc` reads `register` before anything writes it or lets go of it; a
 * let-go reads nothing.
 */
function readAgain(code: CodeFunction, pc: number, register: Register): boolean {
  return reaches(code, successorsOf(code.instructions[pc] as Instruction, pc), (instruction) => {
    if (instruction.kind === 'letGo') {
      return instruction.registers.includes(register) ? 'stop' : 'goOn';
    }
    const { written } = operandsOf(instruction);
    if (valuesRead(instruction).includes(register)) {
      return 'found';
    }
    return written.includes(register) ? 'stop' : 'goOn';
  });
}

/** Whether a call of `code` can still end from `pc`: some path reaches a `return` or `stopped`. */
function endsFrom(code: CodeFunction, pc: number): boolean {
  return reaches(code, [pc], (instruction) =>
    instruction.kind === 'return' || instruction.kind === 'stopped' ? 'found' : 'goOn',
  );
}

/**
 * Whether a path from `starts` meets an instruction `judge` finds, following paths through those it
 * goes on past and no further than those it stops at.
 */
function reaches(
  code: CodeFunction,
  starts: readonly number[],
  judge: (instruction: Instruction) => 'found' | 'goOn' | 'stop',
): boolean {
  const seen = new Set<number>();
  const pending = [...starts];
  for (let at = pending.pop(); at !== undefined; at = pending.pop()) {
    const instruction = code.instructions[at];
    if (instruction !== undefined && !seen.has(at)) {
      seen.add(at);
      const judged = judge(instruction);
      if (judged === 'found') {
        return true;
      }
      if (judged === 'goOn') {
        pending.push(...successorsOf(instruction, at));
      }
    }
  }
  return false;
}

/** The registers `instruction` lets go of: a `letGo`'s, or a `return`'s releasing. */
function releasedBy(instruction: Instruction): readonly Register[] {
  switch (instruction.kind) {
    case 'letGo':
      return instruction.registers;
    case 'return':
      return instruction.releasing;
    default:
      return [];
  }
}

/** `code` with `register` taken out of every let-go. */
function withoutLetGo(code: CodeFunction, register: Register): CodeFunction {
  const kept = (registers: readonly Register[]) => registers.filter((each) => each !== register);
  return {
    ...code,
    instructions: code.instructions.map((instruction) => {
      switch (instruction.kind) {
        case 'letGo':
          return { ...instruction, registers: kept(instruction.registers) };
        case 'return':
          return { ...instruction, releasing: kept(instruction.releasing) };
        default:
          return instruction;
      }
    }),
  };
}
