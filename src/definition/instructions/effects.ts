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
  /**
   * Whether it may raise a panic, which a termination's disposal passes over, unwinding through the
   * call (runtime/run/holders/lifetimes `unwound`): a call, a resumed wait, a place's check, a
   * value past a limit of the host (§12, §14). A let-go raises none there: a disposal's panic is
   * passed over where it runs. Nor does a lowering bug's throw, which is no panic. A runtime helper
   * running out of the host's stack mid-line is not modelled: no line's own clears are exact then.
   */
  readonly mayPanic: boolean;
}

const none: readonly Register[] = [];

const effects: Handlers<CodeFunction, Instruction, [], Partial<Omit<Effect, 'moved'>>> = {
  constant: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  move: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  copy: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  tuple: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  struct: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  blankStruct: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  variant: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  intoUnion: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  literalOf: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  array: (_, i) => ({ owned: [i.dst] }),
  map: (_, i) => ({ owned: [i.dst] }),
  append: (_, i) => ({ owned: [i.dst] }),
  appendEntry: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  closure: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  currentClosure: (_, i) => ({ borrowed: [i.dst], mayPanic: false }),
  tupleItem: (_, i) => ({ borrowed: [i.dst], mayPanic: false }),
  structField: (_, i) => ({ borrowed: [i.dst], mayPanic: false }),
  variantField: (_, i) => ({ borrowed: [i.dst], mayPanic: false }),
  equal: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  not: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  order: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  primitive: (_, i) => ({ owned: [i.dst] }),
  newCell: (_, i) => ({ owned: [i.dst], mayPanic: false }),
  load: (code, i) =>
    code.registers[i.dst]?.borrowed === true ? { borrowed: [i.dst] } : { owned: [i.dst] },
  store: () => ({}),
  reference: (_, i) => ({ borrowed: [i.dst] }),
  lend: (_, i) => ({ borrowed: [i.into] }),
  endLend: () => ({}),
  transient: (_, i) => ({ borrowed: [i.dst], mayPanic: false }),
  contextConstant: (_, i) => ({ taken: { owned: [i.dst], to: i.target }, mayPanic: false }),
  makeContextConstant: () => ({ mayPanic: false }),
  jump: () => ({ mayPanic: false }),
  branch: () => ({ mayPanic: false }),
  switch: () => ({ mayPanic: false }),
  return: (_, i) => ({ letGo: i.releasing, mayPanic: false }),
  unreachable: () => ({ mayPanic: false }),
  call: (_, i) => ({ owned: [i.dst] }),
  currentCall: (_, i) => ({ borrowed: [i.dst], mayPanic: false }),
  given: () => ({ mayPanic: false }),
  rebound: (_, i) => ({ taken: { owned: [i.dst], to: i.landing } }),
  park: (_, i) => ({ owned: [i.dst] }),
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
    mayPanic: found.mayPanic ?? true,
  };
}
