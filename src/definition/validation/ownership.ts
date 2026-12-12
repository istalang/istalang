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
 *   writes it again, not even in a loop's later turn; and its type may reach no disposable (its
 *   `disposable`, a function type's `Send`), which lets go at its block's end (proposal 25B, rule 3).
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
import { type Instruction, operandsOf, successorsOf } from '../instructions/instruction.ts';
import type { Register } from '../operands.ts';
import type { CodeFunction } from '../tables/functions.ts';
import { ownsParameters, transientRegistersOf } from '../tables/functions.ts';
import { reachesDisposable } from '../tables/type-facts.ts';
import type { RunType } from '../tables/types.ts';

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

/** The forward analysis of `code`: each instruction's settled state, and every rule broken. */
function analyzed(
  code: CodeFunction,
  types: readonly RunType[],
): {
  readonly states: readonly (State[] | undefined)[];
  readonly issues: readonly string[];
} {
  const transients = new Set<Register>(transientRegistersOf(code));
  const borrowed = new Set<Register>(
    code.registers.flatMap((entry, register) => (entry.borrowed ? [register] : [])),
  );
  const registers: Registers = {
    transients,
    tracked: (register) => !(transients.has(register) || borrowed.has(register)),
    sources: borrowSources(code),
    disposable: (register) => {
      const entry = code.registers[register];
      return entry !== undefined && reachesDisposable(types, entry.type);
    },
  };
  const owned = new Set(ownsParameters(code).flatMap((owns, at) => (owns ? [at] : [])));
  const states: (State[] | undefined)[] = code.instructions.map(() => undefined);
  states[0] = code.registers.map((_, register) => (owned.has(register) ? owning : empty));
  // An instruction is judged on its last visit, at the state the analysis settles on for it.
  const issuesAt = new Map<number, readonly string[]>();
  const pending = [0];
  while (pending.length > 0) {
    const pc = pending.pop() ?? 0;
    const before = states[pc];
    const subject = code.instructions[pc];
    if (before !== undefined && subject !== undefined) {
      const { after, found, taken } = judged(code, subject, before, registers);
      issuesAt.set(
        pc,
        found.map((message) => `at ${String(pc)} (${subject.kind}): ${message}`),
      );
      pending.push(
        ...successorsOf(subject, pc).filter((next) =>
          reachedAnew(states, next, next === taken?.to ? taken.after : after),
        ),
      );
    }
  }
  const issues = [...issuesAt.entries()]
    .toSorted(([first], [second]) => first - second)
    .flatMap(([, found]) => found);
  return { states, issues };
}

/** Joins `after` into what `next` starts with; whether that changed it, so it is judged again. */
function reachedAnew(
  states: (State[] | undefined)[],
  next: number,
  after: readonly State[],
): boolean {
  const known = states[next];
  const merged =
    known === undefined ? [...after] : known.map((state, r) => joined(state, after[r] ?? empty));
  if (known !== undefined && merged.every((state, r) => state === known[r])) {
    return false;
  }
  states[next] = merged;
  return true;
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

/**
 * What each borrowed register of `code` borrows from, as the instructions writing it say: a part's
 * value, a place's root. A parameter, a capture and what the run lends (the closure, the call, a
 * transient's cell) borrow from the caller, which holds them throughout.
 */
export function borrowSources(code: CodeFunction): ReadonlyMap<Register, readonly Register[]> {
  const sources = new Map<Register, Register[]>();
  const add = (dst: Register, source: Register) => {
    if (code.registers[dst]?.borrowed === true) {
      memo(sources, dst, () => []).push(source);
    }
  };
  for (const instruction of code.instructions) {
    switch (instruction.kind) {
      case 'tupleItem':
      case 'structField':
      case 'variantField':
        add(instruction.dst, instruction.src);
        break;
      case 'load':
      case 'reference':
        add(instruction.dst, instruction.place.root.register);
        break;
      default:
        break;
    }
  }
  return sources;
}

/**
 * The owning registers `register` borrows from, at any depth of borrows of borrows, each once;
 * none for an owning one.
 */
function ownersOf(register: Register, registers: Registers): readonly Register[] {
  const owners = new Set<Register>();
  const seen = new Set<Register>();
  const pending = [...(registers.sources.get(register) ?? [])];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (!seen.has(next)) {
      seen.add(next);
      if (registers.tracked(next)) {
        owners.add(next);
      } else {
        pending.push(...(registers.sources.get(next) ?? []));
      }
    }
  }
  return [...owners];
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
  return ownersOf(register, registers).flatMap((owner) =>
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
