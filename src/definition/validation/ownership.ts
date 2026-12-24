/**
 * The ownership verifier (ir-first design, decision 5): every register owning a value lets go of
 * it, or moves it on, exactly once on every path, so no backend leaks a holder or lets go twice.
 *
 * A forward analysis over the code's paths gives each owning register a state: what the paths
 * reaching an instruction may have left in it: empty, owning, moved out of, or ended, let go of at
 * its last use. Borrowed registers own nothing and are left out, as are the registers of
 * transients, whose cells the runtime keeps for the call making them (../instructions/places.ts),
 * and plain ones; each register's class is ../analysis/forward.ts `registerClassOf`'s: no holder of a plain value is counted, so
 * moving out of one copies it, writing one leaks nothing, and a let-go of one is refused, as of any
 * register owning nothing.
 * A parameter its call hands over (../tables/functions.ts `ownsParameters`) owns from the start.
 *
 * - Writing into a register that may own something leaks it: lowering lets go of it first.
 * - Reading a register needs it owning on some path and moved out of on none: a hold dropped on
 *   one path reads what that path gave away. A register empty on some paths, never written there
 *   or let go of in a loop's earlier turn, may be read where a test those paths made tells them
 *   apart, as a pattern's binding is read where it matched. Moving out of one reads it so, then
 *   leaves it moved out of; moving out of a borrowed one, or letting go of one, is a
 *   contradiction. Letting go of an empty register does nothing.
 * - A let-go at a last use (`lastUse`) ends its register: no path reads it after, until something
 *   writes it again, not even in a loop's later turn; and its type may reach no disposable (a function
 *   type's `reachesDisposable`, its `Send`), which lets go at its block's end (proposal 25B, rule 3).
 * - A borrowed register is read only while what it borrows from (a part's value, a place's root,
 *   through borrows of borrows) is neither ended nor moved out of on any path.
 * - `return` and `stopped` end the call: nothing may still own anything there but what `return`
 *   moves out, which it can't let go of too.
 * - A write that jumps when it finds a value (`contextConstant`, `rebound`) owns it only where it
 *   jumps to; going on, it found none, and the register stays as it was.
 */

import { borrowSources, ownersOf } from '../analysis/borrows.ts';
import { forwardAnalysis, type RegisterClass, registerClassesIn } from '../analysis/forward.ts';
import { effectOf } from '../instructions/effects.ts';
import { type Instruction, operandsOf } from '../instructions/instruction.ts';
import type { Register } from '../operands.ts';
import type { CodeFunction } from '../tables/functions.ts';
import { ownsParameters } from '../tables/functions.ts';
import { reachesDisposable } from '../tables/type-facts.ts';
import type { RunType } from '../tables/types.ts';
import { type Leaving, RegisterStates } from './register-states.ts';

/** Every way `code` breaks the ownership rules, each naming the instruction; `types` its types. */
export function ownershipIssues(code: CodeFunction, types: readonly RunType[]): readonly string[] {
  return analyzed(code, types).issues;
}

/**
 * The registers each instruction of `code` finds owning their value on every path reaching it; none
 * for an instruction no path reaches. Borrowed registers and transients' own nothing.
 */
export function owningBefore(
  code: CodeFunction,
  types: readonly RunType[],
): readonly (ReadonlySet<Register> | undefined)[] {
  return registersWhere(code, types, (states) => states.owningOnEvery());
}

/**
 * The registers each instruction of `code` finds owning their value on some path reaching it; none
 * for an instruction no path reaches. What codegen's `emptyBefore`
 * (definition/analysis/empty-registers.ts) is held to.
 */
export function mayOwnBefore(
  code: CodeFunction,
  types: readonly RunType[],
): readonly (ReadonlySet<Register> | undefined)[] {
  return registersWhere(code, types, (states) => states.owning());
}

/** The registers `among` picks of what reaches each instruction of `code`; none where none reach. */
function registersWhere(
  code: CodeFunction,
  types: readonly RunType[],
  among: (states: RegisterStates) => readonly Register[],
): readonly (ReadonlySet<Register> | undefined)[] {
  return analyzed(code, types).states.map((states) =>
    states === undefined ? undefined : new Set(among(states)),
  );
}

/** The forward analysis of `code`: each instruction's settled state, and every rule broken. */
function analyzed(
  code: CodeFunction,
  types: readonly RunType[],
): {
  readonly states: readonly (RegisterStates | undefined)[];
  readonly issues: readonly string[];
} {
  const classes = [...code.registers.keys()].map(registerClassesIn(code, types));
  const classOf = (register: Register) => classes[register];
  const registers: Registers = {
    classOf,
    tracked: (register) => classOf(register) === 'owning',
    sources: borrowSources(code),
    disposable: (register) => {
      const entry = code.registers[register];
      return entry !== undefined && reachesDisposable(types, entry.type);
    },
  };
  const owned = ownsParameters(code).flatMap((owns, at) => (owns ? [at] : []));
  return forwardAnalysis(code, RegisterStates.startingWith(code.registers.length, owned), {
    judge: (subject, before) => judged(code, subject, before, registers),
    join: (known, arriving) => ({ state: known.joinedWith(arriving) }),
  });
}

/**
 * Each register's class (../analysis/forward.ts `registerClassOf`); those the rules follow, the
 * owning ones; what each borrowed register borrows from; and whether a register's values may reach
 * a disposable.
 */
interface Registers {
  readonly classOf: (register: Register) => RegisterClass | undefined;
  readonly tracked: (register: Register) => boolean;
  readonly sources: ReadonlyMap<Register, readonly Register[]>;
  readonly disposable: (register: Register) => boolean;
}

/** The states after `subject` runs from `before`, and every rule it breaks there. */
function judged(
  code: CodeFunction,
  subject: Instruction,
  before: RegisterStates,
  registers: Registers,
): {
  readonly after: RegisterStates;
  readonly found: readonly string[];
  readonly taken: { readonly after: RegisterStates; readonly to: number } | undefined;
} {
  const after = before.clone();
  const effect = effectOf(code, subject);
  const { tracked } = registers;
  const taken =
    effect.taken === undefined ? undefined : { after: before.clone(), to: effect.taken.to };
  const read = operandsOf(subject).read.filter((r) => !effect.kept.includes(r));
  const found = [
    ...read.filter((r) => tracked(r) && !effect.letGo.includes(r)).flatMap((r) => readOf(r, after)),
    ...read.filter((r) => !tracked(r)).flatMap((r) => borrowedReadOf(r, after, registers)),
    ...effect.moved
      .filter((r) => effect.letGo.includes(r))
      .map((r) => `moves out of register ${String(r)} and lets go of it.`),
    ...movingOut(effect.moved, after, registers),
    ...(effect.lastUse ? endedEarly(effect.letGo, registers) : []),
    ...letGoOf(effect.letGo, after, tracked, effect.lastUse ? 'ended' : 'empty'),
    ...writtenOwning(effect.owned, after, registers),
    ...effect.borrowed.filter(tracked).map((r) => `borrows into owning register ${String(r)}.`),
    ...(subject.kind === 'return' || subject.kind === 'stopped' ? stillOwning(after, tracked) : []),
    ...(taken === undefined
      ? []
      : writtenOwning(effect.taken?.owned ?? [], taken.after, registers)),
  ];
  return { after, found, taken };
}

/** Reading `register`, at `states`, or moving out of it: it owns on some path, given away on none. */
function readOf(
  register: Register,
  states: RegisterStates,
  verb: 'reads' | 'moves out of' = 'reads',
): string[] {
  const named = `${verb} register ${String(register)}`;
  if (states.may(register, 'moved')) {
    return [`${named}, moved out of on some path.`];
  }
  if (states.may(register, 'ended')) {
    return [`${named} past its last use on some path.`];
  }
  return states.may(register, 'owning') ? [] : [`${named}, empty on every path.`];
}

/** A read of the borrowed `register`: what it borrows from must still hold it on every path. */
function borrowedReadOf(register: Register, after: RegisterStates, registers: Registers): string[] {
  return ownersOf(register, registers.sources, registers.tracked).flatMap((owner) =>
    after.may(owner, 'moved') || after.may(owner, 'ended')
      ? [
          `reads register ${String(register)}, borrowed from register ${String(owner)}, which no longer holds it on some path.`,
        ]
      : [],
  );
}

/** A let-go at a last use of `registers` whose values may reach a disposable, which holds to its block's end. */
function endedEarly(registers: readonly Register[], scope: Registers): string[] {
  return registers
    .filter(scope.disposable)
    .map(
      (register) =>
        `lets go of register ${String(register)} at its last use, though its value may reach a disposable.`,
    );
}

function movingOut(
  registers: readonly Register[],
  after: RegisterStates,
  { classOf }: Registers,
): string[] {
  return registers.flatMap((register) => {
    switch (classOf(register)) {
      case 'owning': {
        const found = readOf(register, after, 'moves out of');
        after.leave(register, 'moved');
        return found;
      }
      case 'borrowed':
      case 'transient':
        return [`moves out of register ${String(register)}, which owns nothing.`];
      default:
        // Moving out of a plain register copies it.
        return [];
    }
  });
}

function letGoOf(
  letGo: readonly Register[],
  after: RegisterStates,
  tracked: (register: Register) => boolean,
  left: Leaving,
): string[] {
  return letGo.flatMap((register) => {
    after.leave(register, left);
    return tracked(register)
      ? []
      : [`lets go of register ${String(register)}, which owns nothing.`];
  });
}

function writtenOwning(
  owned: readonly Register[],
  after: RegisterStates,
  { classOf }: Registers,
): string[] {
  return owned.flatMap((register) => {
    switch (classOf(register)) {
      case 'owning': {
        const owns = after.may(register, 'owning');
        after.leave(register, 'owning');
        return owns ? [`overwrites what register ${String(register)} owns.`] : [];
      }
      case 'borrowed':
        return [`writes an owned value into borrowed register ${String(register)}.`];
      default:
        // A transient's cell is the run's; a plain value has no holder to count.
        return [];
    }
  });
}

function stillOwning(
  after: RegisterStates,
  tracked: (register: Register) => boolean,
): readonly string[] {
  return after
    .owning()
    .filter(tracked)
    .map((register) => `ends the call while register ${String(register)} still owns its value.`);
}
