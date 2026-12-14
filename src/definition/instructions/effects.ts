/**
 * What each instruction does to its registers' ownership (`effectOf`), read by the ownership
 * verifier (../validation/ownership.ts) and by every analysis over a code entry's paths
 * (../analysis/), and whether it may panic, which a catch over it reads (codegen/unwinding.ts).
 *
 * A conditional write (`taken`) owns only on the jump to its label, as a context constant found or
 * a function bound to a slot: going on past it, its register stays empty.
 */

import { type Handlers, handlerOf } from '../../foundation/structures/kind-table.ts';
import type { Register } from '../operands.ts';
import type { CodeFunction } from '../tables/functions.ts';
import { type Instruction, operandsOf } from './instruction.ts';

/** What an instruction does to ownership: what it moves out of (`operandsOf`), and what it writes owning. */
export interface Effect {
  readonly moved: readonly Register[];
  readonly owned: readonly Register[];
  readonly borrowed: readonly Register[];
  readonly letGo: readonly Register[];
  /** Whether its let-go is at its registers' last use (./lifetimes.ts). */
  readonly lastUse: boolean;
  readonly taken: { readonly owned: readonly Register[]; readonly to: number } | undefined;
}

const none: readonly Register[] = [];

/** An instruction's row: its effect, and whether it may panic (`mayPanic`), true unless it says. */
type Row = Partial<Omit<Effect, 'moved'>> & { readonly mayPanic?: boolean };

const effects: Handlers<CodeFunction, Instruction, [], Row> = {
  constant: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  move: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  // A hold counts; a test build's copy for `clone` walks with a stack of its own.
  copy: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  // The builders take their parts as given, past no limit of the host.
  tuple: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  struct: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  blankStruct: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  variant: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  // Builds a variant; the union value it replaces is let go of, which raises none (`mayPanic`).
  intoUnion: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  // Reads its type entry; finding none is a lowering bug, not a panic.
  literalOf: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  // A spread, an entry or an item may pass the host's length limit, a panic (§12).
  array: (_, i) => ({ owned: [i.dst] }),
  map: (_, i) => ({ owned: [i.dst] }),
  append: (_, i) => ({ owned: [i.dst] }),
  // A `Map` has no length limit the host words as a panic; a replaced entry is let go of.
  appendEntry: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  closure: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  currentClosure: (_, i) => ({ borrowed: [i.dst], mayPanic: false }),
  tupleItem: (_, i) => ({ borrowed: [i.dst], mayPanic: false }),
  structField: (_, i) => ({ borrowed: [i.dst], mayPanic: false }),
  variantField: (_, i) => ({ borrowed: [i.dst], mayPanic: false }),
  // `==` walks values with a stack of its own (foundation/language).
  equal: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  not: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  order: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  primitive: (_, i) => ({ owned: [i.dst] }),
  // Builds a cell and holds it.
  newCell: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  load: (code, i) =>
    code.registers[i.dst]?.borrowed === true ? { borrowed: [i.dst] } : { owned: [i.dst] },
  store: () => ({}),
  reference: (_, i) => ({ borrowed: [i.dst] }),
  lend: (_, i) => ({ borrowed: [i.into] }),
  endLend: () => ({}),
  // Reads a cell the call shares, or none.
  transient: (_, i) => ({ borrowed: [i.dst], mayPanic: false }),
  // A context constant read once its instance ended, or while it is being made, panics.
  contextConstant: (_, i) => ({ taken: { owned: [i.dst], to: i.target } }),
  makeContextConstant: () => ({}),
  jump: () => ({ mayPanic: false }),
  branch: () => ({ mayPanic: false }),
  // A `switch` past its targets with no `otherwise` is a lowering bug, as is `unreachable`.
  switch: () => ({ mayPanic: false }),
  // A let-go raises no panic a termination unwinds with: a disposal's is passed over where it runs.
  return: (_, i) => ({ letGo: i.releasing, mayPanic: false }),
  unreachable: () => ({ mayPanic: false }),
  call: (_, i) => ({ owned: [i.dst] }),
  currentCall: (_, i) => ({ borrowed: [i.dst], mayPanic: false }),
  given: () => ({ mayPanic: false }),
  rebound: (_, i) => ({ taken: { owned: [i.dst], to: i.landing } }),
  // Saves its frame and returns; resumed, it takes a decision, a value or a stop, never a panic.
  park: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  stopped: () => ({ mayPanic: false }),
  letGo: (_, i) => ({ letGo: i.registers, lastUse: i.lastUse === true, mayPanic: false }),
};

/** What `subject` does to ownership (`Effect`), as `code` reads it. */
export function effectOf(code: CodeFunction, subject: Instruction): Effect {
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

/**
 * Whether `subject` may raise a panic, which a termination's disposal passes over, unwinding through
 * the call (runtime/run/holders/lifetimes `unwound`): a call, a place's check, a context constant's
 * read or making, a value past a limit of the host (§12, §14). A let-go raises none there: a
 * disposal's panic is passed over where it runs. Nor does a lowering bug's throw, which is no
 * panic. A runtime helper running out of the host's stack mid-line is not modelled: no line's own
 * clears are exact then.
 */
export function mayPanic(code: CodeFunction, subject: Instruction): boolean {
  return handlerOf(effects, subject)(code, subject).mayPanic ?? true;
}
