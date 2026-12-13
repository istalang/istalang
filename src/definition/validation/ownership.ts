/**
 * The ownership verifier (ir-first design, decision 5): every register owning a value lets go of
 * it, or moves it on, exactly once on every path, so no backend leaks a holder or lets go twice.
 *
 * A forward analysis over the code's paths gives each owning register a state: what the paths
 * reaching an instruction may have left in it: empty, owning, moved out of, or ended, let go of at
 * its last use. Borrowed registers own nothing and are left out, as are the registers of
 * transients, whose cells the runtime keeps for the call making them (../instructions/places.ts).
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

import { compareOrdered } from '../../foundation/language/values/order.ts';
import { type Handlers, handlerOf } from '../../foundation/structures/kind-table.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { type Instruction, operandsOf } from '../instructions/instruction.ts';
import type { Register } from '../operands.ts';
import type { CodeFunction } from '../tables/functions.ts';
import { ownsParameters, transientRegistersOf } from '../tables/functions.ts';
import { reachesDisposable } from '../tables/type-facts.ts';
import type { RunType } from '../tables/types.ts';
import { borrowSources, forwardAnalysis, ownersOf, owningIn } from './forward.ts';

/**
 * What a path may leave a register as: empty (never written, or let go of), owning, moved out of,
 * or ended (let go of at its last use).
 */
type Leaving = 'empty' | 'owning' | 'moved' | 'ended';

/**
 * A register's state where control reaches: what the paths reaching there may leave it as, one
 * interned set per combination, so states compare by identity; a join is their union.
 */
type State = ReadonlySet<Leaving>;

const interned = new Map<string, State>();

function stateOf(leaving: Iterable<Leaving>): State {
  const sorted = [...new Set(leaving)].toSorted(compareOrdered);
  return memo(interned, sorted.join(), () => new Set(sorted));
}

function joined(first: State, second: State): State {
  return first === second ? first : stateOf([...first, ...second]);
}

const empty = stateOf(['empty']);
const owning = stateOf(['owning']);
const moved = stateOf(['moved']);
const ended = stateOf(['ended']);

/**
 * What an instruction does to ownership: what it moves out of (`operandsOf`), and what it writes
 * owning. A
 * conditional write (`taken`) owns only on the jump to its label, as a context constant found or a
 * function bound to a slot: going on past it, its register stays empty.
 */
interface Effect {
  readonly moved: readonly Register[];
  readonly owned: readonly Register[];
  readonly borrowed: readonly Register[];
  readonly letGo: readonly Register[];
  /** Whether its let-go is at its registers' last use (../instructions/lifetimes.ts). */
  readonly lastUse: boolean;
  readonly taken: { readonly owned: readonly Register[]; readonly to: number } | undefined;
}

const none: readonly Register[] = [];

const effects: Handlers<CodeFunction, Instruction, [], Partial<Omit<Effect, 'moved'>>> = {
  constant: (_, i) => ({ owned: [i.dst] }),
  move: (_, i) => ({ owned: [i.dst] }),
  copy: (_, i) => ({ owned: [i.dst] }),
  tuple: (_, i) => ({ owned: [i.dst] }),
  struct: (_, i) => ({ owned: [i.dst] }),
  blankStruct: (_, i) => ({ owned: [i.dst] }),
  variant: (_, i) => ({ owned: [i.dst] }),
  intoUnion: (_, i) => ({ owned: [i.dst] }),
  literalOf: (_, i) => ({ owned: [i.dst] }),
  array: (_, i) => ({ owned: [i.dst] }),
  map: (_, i) => ({ owned: [i.dst] }),
  append: (_, i) => ({ owned: [i.dst] }),
  appendEntry: (_, i) => ({ owned: [i.dst] }),
  closure: (_, i) => ({ owned: [i.dst] }),
  currentClosure: (_, i) => ({ borrowed: [i.dst] }),
  tupleItem: (_, i) => ({ borrowed: [i.dst] }),
  structField: (_, i) => ({ borrowed: [i.dst] }),
  variantField: (_, i) => ({ borrowed: [i.dst] }),
  equal: (_, i) => ({ owned: [i.dst] }),
  not: (_, i) => ({ owned: [i.dst] }),
  order: (_, i) => ({ owned: [i.dst] }),
  primitive: (_, i) => ({ owned: [i.dst] }),
  newCell: (_, i) => ({ owned: [i.dst] }),
  load: (code, i) =>
    code.registers[i.dst]?.borrowed === true ? { borrowed: [i.dst] } : { owned: [i.dst] },
  store: () => ({}),
  reference: (_, i) => ({ borrowed: [i.dst] }),
  lend: (_, i) => ({ borrowed: [i.into] }),
  endLend: () => ({}),
  transient: (_, i) => ({ borrowed: [i.dst] }),
  contextConstant: (_, i) => ({ taken: { owned: [i.dst], to: i.target } }),
  makeContextConstant: () => ({}),
  jump: () => ({}),
  branch: () => ({}),
  switch: () => ({}),
  return: (_, i) => ({ letGo: i.releasing }),
  unreachable: () => ({}),
  call: (_, i) => ({ owned: [i.dst] }),
  currentCall: (_, i) => ({ borrowed: [i.dst] }),
  given: () => ({}),
  rebound: (_, i) => ({ taken: { owned: [i.dst], to: i.landing } }),
  park: (_, i) => ({ owned: [i.dst] }),
  stopped: () => ({}),
  letGo: (_, i) => ({ letGo: i.registers, lastUse: i.lastUse === true }),
};

function effectOf(code: CodeFunction, subject: Instruction): Effect {
  const found = handlerOf(effects, subject)(code, subject);
  return {
    moved: operandsOf(subject).moved,
    owned: found.owned ?? none,
    borrowed: found.borrowed ?? none,
    letGo: found.letGo ?? none,
    lastUse: found.lastUse ?? false,
    taken: found.taken,
  };
}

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
  return analyzed(code, types).states.map((state) =>
    state === undefined
      ? undefined
      : new Set(state.flatMap((each, register) => (each === owning ? [register] : []))),
  );
}

/**
 * Whether instruction `at` of `code` finds `register` owning nothing on every path reaching it:
 * never written, let go of, moved out of or ended, so letting go of it there does nothing, and a
 * backend needn't (codegen/instructions/holders.ts). Never, for an instruction no path reaches.
 * The verifier's effects over a lattice of its own, whether a register may own, since the
 * verifier's full states cost a build several times what emitting it does.
 */
export function emptyBefore(code: CodeFunction): (at: number, register: Register) => boolean {
  const tracked = owningIn(code);
  const handedOver = ownsParameters(code);
  const owningAlso = (before: readonly boolean[], registers: readonly Register[]) => {
    const after = [...before];
    for (const register of registers) {
      after[register] = true;
    }
    return after;
  };
  const { states } = forwardAnalysis<readonly boolean[]>(
    code,
    code.registers.map((_, register) => handedOver[register] === true),
    {
      judge: (subject, before) => {
        const { moved: movedOut, letGo, owned: written, taken } = effectOf(code, subject);
        const after = owningAlso(before, written);
        for (const register of [...movedOut, ...letGo]) {
          after[register] = written.includes(register);
        }
        const jump =
          taken === undefined
            ? undefined
            : { after: owningAlso(before, taken.owned), to: taken.to };
        return { after, found: [], taken: jump };
      },
      join: (known, arriving) => {
        let merged: boolean[] | undefined;
        arriving.forEach((may, register) => {
          if (may && known[register] !== true) {
            merged ??= [...known];
            merged[register] = true;
          }
        });
        return { state: merged ?? known };
      },
    },
  );
  return (at, register) => {
    const state = states[at];
    return state !== undefined && state[register] !== true && tracked(register);
  };
}

/** The forward analysis of `code`: each instruction's settled state, and every rule broken. */
function analyzed(
  code: CodeFunction,
  types: readonly RunType[],
): {
  readonly states: readonly (readonly State[] | undefined)[];
  readonly issues: readonly string[];
} {
  const registers: Registers = {
    transients: new Set<Register>(transientRegistersOf(code)),
    tracked: owningIn(code),
    sources: borrowSources(code),
    disposable: (register) => {
      const entry = code.registers[register];
      return entry !== undefined && reachesDisposable(types, entry.type);
    },
  };
  const owned = new Set(ownsParameters(code).flatMap((owns, at) => (owns ? [at] : [])));
  return forwardAnalysis<readonly State[]>(
    code,
    code.registers.map((_, register) => (owned.has(register) ? owning : empty)),
    {
      judge: (subject, before) => judged(code, subject, before, registers),
      join: (known, arriving) => {
        const merged = known.map((state, r) => joined(state, arriving[r] ?? empty));
        return { state: merged.every((state, r) => state === known[r]) ? known : merged };
      },
    },
  );
}

/**
 * Which registers the rules follow: neither borrowed nor a transient's; what each borrowed register
 * borrows from; and whether a register's values may reach a disposable.
 */
interface Registers {
  readonly transients: ReadonlySet<Register>;
  readonly tracked: (register: Register) => boolean;
  readonly sources: ReadonlyMap<Register, readonly Register[]>;
  readonly disposable: (register: Register) => boolean;
}

/** The states after `subject` runs from `before`, and every rule it breaks there. */
function judged(
  code: CodeFunction,
  subject: Instruction,
  before: readonly State[],
  registers: Registers,
): {
  readonly after: State[];
  readonly found: readonly string[];
  readonly taken: { readonly after: State[]; readonly to: number } | undefined;
} {
  const after = [...before];
  const effect = effectOf(code, subject);
  const { tracked } = registers;
  const taken =
    effect.taken === undefined ? undefined : { after: [...before], to: effect.taken.to };
  const { read } = operandsOf(subject);
  const found = [
    ...read
      .filter((r) => tracked(r) && !effect.letGo.includes(r))
      .flatMap((r) => readOf(r, after[r])),
    ...read.filter((r) => !tracked(r)).flatMap((r) => borrowedReadOf(r, after, registers)),
    ...effect.moved
      .filter((r) => effect.letGo.includes(r))
      .map((r) => `moves out of register ${String(r)} and lets go of it.`),
    ...movingOut(effect.moved, after, tracked),
    ...(effect.lastUse ? endedEarly(effect.letGo, registers) : []),
    ...letGoOf(effect.letGo, after, tracked, effect.lastUse ? ended : empty),
    ...writtenOwning(effect.owned, after, registers),
    ...effect.borrowed.filter(tracked).map((r) => `borrows into owning register ${String(r)}.`),
    ...(subject.kind === 'return' || subject.kind === 'stopped' ? stillOwning(after, tracked) : []),
    ...(taken === undefined
      ? []
      : writtenOwning(effect.taken?.owned ?? none, taken.after, registers)),
  ];
  return { after, found, taken };
}

/** Reading `register`, at `state`, or moving out of it: it owns on some path, given away on none. */
function readOf(
  register: Register,
  state: State | undefined,
  verb: 'reads' | 'moves out of' = 'reads',
): string[] {
  const named = `${verb} register ${String(register)}`;
  if (state?.has('moved') === true) {
    return [`${named}, moved out of on some path.`];
  }
  if (state?.has('ended') === true) {
    return [`${named} past its last use on some path.`];
  }
  return state?.has('owning') === true ? [] : [`${named}, empty on every path.`];
}

/** A read of the borrowed `register`: what it borrows from must still hold it on every path. */
function borrowedReadOf(
  register: Register,
  after: readonly State[],
  registers: Registers,
): string[] {
  return ownersOf(register, registers.sources, registers.tracked).flatMap((owner) =>
    after[owner]?.has('moved') === true || after[owner]?.has('ended') === true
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
  after: State[],
  tracked: (register: Register) => boolean,
): string[] {
  return registers.flatMap((register) => {
    const was = after[register];
    after[register] = moved;
    if (!tracked(register)) {
      return [`moves out of register ${String(register)}, which owns nothing.`];
    }
    return readOf(register, was, 'moves out of');
  });
}

function letGoOf(
  letGo: readonly Register[],
  after: State[],
  tracked: (register: Register) => boolean,
  leaving: State,
): string[] {
  return letGo.flatMap((register) => {
    after[register] = leaving;
    return tracked(register)
      ? []
      : [`lets go of register ${String(register)}, which owns nothing.`];
  });
}

function writtenOwning(
  owned: readonly Register[],
  after: State[],
  { transients, tracked }: Registers,
): string[] {
  return owned.flatMap((register) => {
    if (transients.has(register)) {
      return [];
    }
    if (!tracked(register)) {
      return [`writes an owned value into borrowed register ${String(register)}.`];
    }
    const was = after[register];
    after[register] = owning;
    return was?.has('owning') === true
      ? [`overwrites what register ${String(register)} owns.`]
      : [];
  });
}

function stillOwning(after: readonly State[], tracked: (register: Register) => boolean): string[] {
  return after.flatMap((state, register) =>
    state.has('owning') && tracked(register)
      ? [`ends the call while register ${String(register)} still owns its value.`]
      : [],
  );
}
