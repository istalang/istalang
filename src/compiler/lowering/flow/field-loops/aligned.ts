/**
 * Whether a field loop's passes, as written one after another (§11.2), are one code run per pass:
 * each pass's code, its own registers and labels read as the first pass's, alike up to
 * representation as instances of a class are (tables/folding/classes.ts `shapeOf`), each label
 * placed at the same spot.
 *
 * - **A pass's own** registers are those allocated while it was written, but the entry's result,
 *   which a `return` allocates where it first stands; its own labels are those placed in its code.
 *   The n-th of each pass's stands for the first pass's n-th.
 * - **Never alike:** a pass referring to another pass's own register or label, or code a run-time
 *   loop can't run: a `park` or `rebound`, whose landing a snapshot or a test names, and a
 *   transient, whose cell is its call's.
 * - **A loop nested** in the passes, run at run time already, reads the same items by pass in each,
 *   its counter being each pass's own; where its items differ by pass the passes aren't alike.
 */

import {
  type Instruction,
  instruction as instructionSchema,
} from '../../../../definition/instructions/instruction.ts';
import type { Register } from '../../../../definition/operands.ts';
import { renumbered } from '../../../../definition/references.ts';
import type { RegisterEntry } from '../../../../definition/tables/functions.ts';
import type { TypeDefinition } from '../../../../definition/tables/types.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Label, Written } from '../../functions/code/written-code.ts';
import { shapeOf } from '../../tables/folding/classes.ts';
import { sharedOf } from '../../tables/folding/operands.ts';
import type { MemberScope, Sharing } from '../../tables/folding/sharing.ts';

/** One pass as written: its code, and the registers allocated while it was. */
export interface WrittenPass {
  readonly code: readonly Written[];
  readonly registers: readonly Register[];
}

/** What comparing passes reads besides them. */
export interface PassScope {
  readonly registers: readonly RegisterEntry[];
  readonly types: readonly TypeDefinition[];
  /** A register no pass owns though allocated while one was written: the entry's result. */
  readonly shared: Register | undefined;
}

/** Passes alike: each one's code read as the first's, each one's own registers, and their scopes. */
export interface AlignedPasses {
  readonly passes: readonly (readonly Written[])[];
  readonly owns: readonly (readonly Register[])[];
  /** What each pass's code, read as the first's, reads of registers, as a member's (`Sharing`). */
  readonly members: readonly MemberScope[];
}

const refused = new Set<Instruction['kind']>(['park', 'rebound', 'transient']);

/** `passes` read as the first, where they are alike; undefined where they aren't. */
export function alignedPasses(
  passes: readonly WrittenPass[],
  scope: PassScope,
): AlignedPasses | undefined {
  const [first = unreachable('A loop has passes.')] = passes;
  const owns = passes.map((pass) => ownRegisters(pass, scope));
  const placed = passes.map(placedLabels);
  const [own = [], ...others] = owns;
  const [firstPlaced = []] = placed;
  if (
    passes.some((pass) => pass.code.length !== first.code.length) ||
    others.some((each) => each.length !== own.length) ||
    placed.some((each) => each.length !== firstPlaced.length)
  ) {
    return undefined;
  }
  const foreign = {
    registers: new Set(owns.flat()),
    labels: new Set(placed.flat()),
  };
  const read = passes.map((pass, at) =>
    readAsFirst(pass.code, {
      register: asFirst(owns[at] ?? [], own, foreign.registers),
      label: asFirst(placed[at] ?? [], firstPlaced, foreign.labels),
    }),
  );
  if (read.some((each) => each === undefined)) {
    return undefined;
  }
  const aligned = read as readonly (readonly Written[])[];
  const members = owns.map((each) => memberOf(scope, each, own));
  return alike(aligned, members) ? { passes: aligned, owns, members } : undefined;
}

/** The first pass's code, an operand reading its pass's item by `sharing` where passes differ. */
export function sharedPasses({ passes }: AlignedPasses, sharing: Sharing): Written[] {
  const [first = unreachable('A loop has passes.')] = passes;
  return first.map((each, at) =>
    'placed' in each
      ? each
      : ({
          ...sharedOf(
            passes.map((pass) => instructionOf(pass[at])),
            sharing,
          ),
          span: each.span,
        } as Written),
  );
}

/** The registers `pass` owns, in order. */
function ownRegisters({ registers }: WrittenPass, { shared }: PassScope): readonly Register[] {
  return registers.filter((register) => register !== shared);
}

/** The labels placed in `pass`'s code, in order. */
function placedLabels(pass: WrittenPass): readonly number[] {
  return pass.code.flatMap((each) => ('placed' in each ? [each.placed.id] : []));
}

/**
 * Reads a pass's own references as the first pass's (`own` its, `first` the first's); undefined
 * for a reference to another pass's own (`foreign`).
 */
function asFirst(
  own: readonly number[],
  first: readonly number[],
  foreign: ReadonlySet<number>,
): (reference: number) => number | undefined {
  const positions = new Map(own.map((reference, at) => [reference, at]));
  return (reference) => {
    const at = positions.get(reference);
    if (at !== undefined) {
      return first[at] ?? unreachable('Passes own alike.');
    }
    return foreign.has(reference) ? undefined : reference;
  };
}

/** `code` with its references read by `renumbering`; undefined where one is another pass's. */
function readAsFirst(
  code: readonly Written[],
  renumbering: {
    readonly register: (register: number) => number | undefined;
    readonly label: (label: number) => number | undefined;
  },
): readonly Written[] | undefined {
  let foreign = false;
  const guarded = (asFirstOf: (reference: number) => number | undefined) => (reference: number) => {
    const mapped = asFirstOf(reference);
    foreign ||= mapped === undefined;
    return mapped ?? reference;
  };
  const register = guarded(renumbering.register);
  const label = guarded(renumbering.label);
  const read = code.map((each): Written => {
    if ('placed' in each) {
      const placed: Label = { id: label(each.placed.id) };
      return { placed };
    }
    const { span, ...rest } = each;
    // Renumbering keeps the kind; the type system can't follow it through the union.
    return {
      ...(renumbered(instructionSchema, rest as Instruction, { register, label }) as object),
      span,
    } as Written;
  });
  return foreign ? undefined : read;
}

/**
 * Whether `passes`, read as the first, are alike: each label placed at the same spot, each
 * instruction one a run-time loop runs, and their code of one shape (`shapeOf`), each read as its
 * member.
 */
function alike(passes: readonly (readonly Written[])[], members: readonly MemberScope[]): boolean {
  const [first = []] = passes;
  const placedAt = (each: Written | undefined) =>
    each !== undefined && 'placed' in each ? each.placed.id : undefined;
  if (!first.every((each, at) => passes.every((pass) => placedAt(pass[at]) === placedAt(each)))) {
    return false;
  }
  const code = passes.map((pass) =>
    pass.flatMap((each) => ('placed' in each ? [] : [instructionOf(each)])),
  );
  const [firstCode = []] = code;
  if (firstCode.some(({ kind }) => refused.has(kind))) {
    return false;
  }
  const shapes = code.map((each, at) =>
    shapeOf(members[at] ?? unreachable('A member per pass.'), each),
  );
  return shapes.every((shape) => shape === shapes[0]);
}

/** What a pass's code, read as the first's, reads of registers: each of the first's own as its. */
function memberOf(
  { registers, types }: PassScope,
  own: readonly Register[],
  first: readonly Register[],
): MemberScope {
  const read = [...registers];
  first.forEach((register, at) => {
    read[register] = registers[own[at] ?? register] ?? unreachable('A register per own.');
  });
  return { entry: { registers: read, captures: [] }, types };
}

/** The instruction `written` is, without its span. */
export function instructionOf(written: Written | undefined): Instruction {
  if (written === undefined || 'placed' in written) {
    return unreachable('Passes are alike, instruction for instruction.');
  }
  const { span: _, ...instruction } = written;
  return instruction as Instruction;
}
