/**
 * One forward analysis over a code entry's paths to a fixpoint, which the code verifiers
 * (../validation/ownership.ts, ../validation/lends.ts) and the analyses beside it share, and which
 * registers own their values.
 *
 * - **A register owns its value** unless it borrows it, holds a transient's cell, which the run
 *   keeps for the call making it, or holds a plain value (../tables/type-facts.ts `lifetimeOf`),
 *   which no holder counts: moving out of a plain register copies it, and nothing lets go of it.
 * - **Each instruction is judged on its last visit,** at the state the analysis settles on for it,
 *   so an issue a first, partial visit found never stands.
 * - **A conditional write** (`taken`) reaches its label with a state of its own: going on past it,
 *   the instruction's other successors see the plain one.
 * - **Instructions run in passes over their positions** (structures/graphs/settling.ts): lowering
 *   lays code out with a path's meeting after what leads to it, so only a loop's run again.
 * - **Joining** is the rules': a state reached anew is judged again; where paths reaching one
 *   instruction can't be joined, the join names why, beside the instruction they came from.
 */

import { TypedFastBitSet } from 'typedfastbitset';
import { joinBits } from '../../foundation/structures/collections/bits.ts';
import { visitUntilSettled } from '../../foundation/structures/graphs/settling.ts';
import { type Instruction, successorsOf } from '../instructions/instruction.ts';
import type { Register } from '../operands.ts';
import { type CodeFunction, type RegisterEntry, transientKeysOf } from '../tables/functions.ts';
import { type Lifetime, lifetimeOf } from '../tables/type-facts.ts';
import type { RunType, TypeReference } from '../tables/types.ts';

/** What an instruction does to the state, and the rules it breaks there. */
interface Judged<State> {
  readonly after: State;
  readonly found: readonly string[];
  readonly taken?: { readonly after: State; readonly to: number } | undefined;
}

/** Where a join lands: the state it settles on (`known` itself where nothing changed), and why paths disagree, if they do. */
interface Joined<State> {
  readonly state: State;
  readonly issue?: string;
}

/** A verifier over the forward analysis: how an instruction moves the state, and how paths join. */
export interface ForwardRules<State> {
  readonly judge: (subject: Instruction, before: State) => Judged<State>;
  readonly join: (known: State, arriving: State) => Joined<State>;
}

/** The analysis of `code` from `entry`: each instruction's settled state, and every rule broken. */
export function forwardAnalysis<State>(
  code: CodeFunction,
  entry: State,
  rules: ForwardRules<State>,
): { readonly states: readonly (State | undefined)[]; readonly issues: readonly string[] } {
  // Validation reads code of no instruction, and code whose control may go on past its last one.
  const inCode = (at: number) => at in code.instructions;
  const states = code.instructions.map((_, at): State | undefined =>
    at === 0 ? entry : undefined,
  );
  const issuesAt = new Map<number, readonly string[]>();
  visitUntilSettled([...code.instructions.keys()], [0].filter(inCode), (pc, wait) => {
    const before = states[pc];
    const subject = code.instructions[pc];
    if (before !== undefined && subject !== undefined) {
      const { after, found, taken } = rules.judge(subject, before);
      const joins = successorsOf(subject, pc)
        .filter(inCode)
        .flatMap((next) =>
          joinedInto(next, next === taken?.to ? taken.after : after, { states, wait, rules }),
        );
      issuesAt.set(pc, [
        ...found.map((message) => `at ${String(pc)} (${subject.kind}): ${message}`),
        ...joins,
      ]);
    }
  });
  const issues = [...issuesAt.entries()]
    .toSorted(([first], [second]) => first - second)
    .flatMap(([, found]) => found);
  return { states, issues };
}

/**
 * What an instruction does to a per-register flag: those it clears and then sets going on, those
 * its conditional write's jump (`taken`) sets on top of what reached it, and the rules it breaks
 * at the flags `before` it.
 */
export interface FlagStep {
  readonly clear?: readonly Register[];
  readonly set: readonly Register[];
  readonly taken?: { readonly set: readonly Register[]; readonly to: number } | undefined;
  readonly found?: readonly string[];
}

/**
 * The registers a fact holds of at one instruction, as readers see it: a bit per register, since a
 * large entry has thousands of each, and an analysis keeps a set for every instruction.
 */
export type RegisterSet = Pick<TypedFastBitSet, 'has' | 'intersects' | typeof Symbol.iterator>;

/**
 * Whether each register may carry a flag where each instruction of `code` runs: set on some path
 * reaching it and not cleared since, from those of `initial`, paths joined by union; none for an
 * instruction no path reaches. Every per-register "may" fact over a code entry is one `step`.
 */
export function mayFlagged(
  code: CodeFunction,
  initial: Iterable<Register>,
  step: (subject: Instruction, before: RegisterSet) => FlagStep,
): {
  readonly states: readonly (RegisterSet | undefined)[];
  readonly issues: readonly string[];
} {
  return forwardAnalysis<TypedFastBitSet>(code, new TypedFastBitSet(initial), {
    judge: (subject, before) => {
      const { clear = [], set, taken, found = [] } = step(subject, before);
      return {
        after: flagged(before, clear, set),
        found,
        taken:
          taken === undefined ? undefined : { after: flagged(before, [], taken.set), to: taken.to },
      };
    },
    join: (known, arriving) => {
      if (arriving.difference_size(known) === 0) {
        return { state: known };
      }
      const state = known.clone();
      joinBits(state, arriving);
      return { state };
    },
  });
}

/** `before` less `clear`, with `set`: `before` itself, which states share, where that changes nothing. */
function flagged(
  before: TypedFastBitSet,
  clear: readonly Register[],
  set: readonly Register[],
): TypedFastBitSet {
  if (
    set.every((register) => before.has(register)) &&
    clear.every((register) => set.includes(register) || !before.has(register))
  ) {
    return before;
  }
  const after = before.clone();
  for (const register of clear) {
    if (after.has(register)) {
      after.remove(register);
    }
  }
  for (const register of set) {
    after.add(register);
  }
  return after;
}

/**
 * Joins `arriving` into what `next` starts with, `next` waiting to be judged again where that
 * changed it; why the paths disagree, if they do.
 */
function joinedInto<State>(
  next: number,
  arriving: State,
  {
    states,
    wait,
    rules,
  }: {
    readonly states: (State | undefined)[];
    readonly wait: (at: number) => void;
    readonly rules: ForwardRules<State>;
  },
): readonly string[] {
  const known = states[next];
  const { state, issue } = known === undefined ? { state: arriving } : rules.join(known, arriving);
  if (state !== known) {
    states[next] = state;
    wait(next);
  }
  return issue === undefined ? [] : [`at ${String(next)}: ${issue}`];
}

/**
 * What a register is to holding values (the banner): it owns its value, borrows it, holds a
 * transient's cell, or holds a plain value. One answer per register, so no reader works one out
 * by elimination.
 */
export type RegisterClass = 'owning' | 'borrowed' | 'transient' | 'plain';

/**
 * The class of a register declared as `entry`, `transient` whether it holds a transient's cell
 * (which only code knows, `transientKeysOf`), `lifetimeClass` its type's
 * (../tables/type-facts.ts `lifetimeOf`). Lowering asks it of code it is writing.
 */
export function registerClassOf(
  entry: RegisterEntry,
  transient: boolean,
  lifetimeClass: (reference: TypeReference) => Lifetime,
): RegisterClass {
  if (transient) {
    return 'transient';
  }
  if (entry.borrowed) {
    return 'borrowed';
  }
  return lifetimeClass(entry.type) === 'counted' ? 'owning' : 'plain';
}

/** The class of each register of `code` (`registerClassOf`); `types` its types. */
export function registerClassesIn(
  code: CodeFunction,
  types: readonly RunType[],
): (register: Register) => RegisterClass | undefined {
  const transients = new Set<Register>(transientKeysOf(code).keys());
  const lifetime = (reference: TypeReference) => lifetimeOf(types, reference);
  return (register) => {
    const entry = code.registers[register];
    return entry === undefined
      ? undefined
      : registerClassOf(entry, transients.has(register), lifetime);
  };
}

/** Whether a register of `code` owns its value (`registerClassesIn`); `types` its types. */
export function owningIn(
  code: CodeFunction,
  types: readonly RunType[],
): (register: Register) => boolean {
  const classOf = registerClassesIn(code, types);
  return (register) => classOf(register) === 'owning';
}
