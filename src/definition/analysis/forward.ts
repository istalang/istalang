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
 * - **Joining** is the rules': a state reached anew is judged again; where paths reaching one
 *   instruction can't be joined, the join names why, beside the instruction they came from.
 */

import { type Instruction, successorsOf } from '../instructions/instruction.ts';
import type { Register } from '../operands.ts';
import {
  type CodeFunction,
  type RegisterEntry,
  transientRegistersOf,
} from '../tables/functions.ts';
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
  const states: (State | undefined)[] = code.instructions.map(() => undefined);
  states[0] = entry;
  const issuesAt = new Map<number, readonly string[]>();
  const pending = [0];
  for (let pc = pending.pop(); pc !== undefined; pc = pending.pop()) {
    const before = states[pc];
    const subject = code.instructions[pc];
    if (before !== undefined && subject !== undefined) {
      const { after, found, taken } = rules.judge(subject, before);
      const joins = successorsOf(subject, pc).flatMap((next) =>
        joinedInto(next, next === taken?.to ? taken.after : after, { states, pending, rules }),
      );
      issuesAt.set(pc, [
        ...found.map((message) => `at ${String(pc)} (${subject.kind}): ${message}`),
        ...joins,
      ]);
    }
  }
  const issues = [...issuesAt.entries()]
    .toSorted(([first], [second]) => first - second)
    .flatMap(([, found]) => found);
  return { states, issues };
}

/**
 * Joins `arriving` into what `next` starts with, queueing `next` to be judged again where that
 * changed it; why the paths disagree, if they do.
 */
function joinedInto<State>(
  next: number,
  arriving: State,
  {
    states,
    pending,
    rules,
  }: {
    readonly states: (State | undefined)[];
    readonly pending: number[];
    readonly rules: ForwardRules<State>;
  },
): readonly string[] {
  const known = states[next];
  const { state, issue } = known === undefined ? { state: arriving } : rules.join(known, arriving);
  if (state !== known) {
    states[next] = state;
    pending.push(next);
  }
  return issue === undefined ? [] : [`at ${String(next)}: ${issue}`];
}

/**
 * Whether a register declared as `entry` owns its value (the banner): neither borrowed nor plain,
 * `lifetimeClass` saying its type's (../tables/type-facts.ts `lifetimeOf`); a transient's cell aside,
 * which only `owningIn` knows.
 */
export function ownsItsValue(
  entry: RegisterEntry,
  lifetimeClass: (reference: TypeReference) => Lifetime,
): boolean {
  return !entry.borrowed && lifetimeClass(entry.type) === 'counted';
}

/** Whether a register of `code` owns its value (the banner); `types` its types. */
export function owningIn(
  code: CodeFunction,
  types: readonly RunType[],
): (register: Register) => boolean {
  const transients = new Set<Register>(transientRegistersOf(code));
  const lifetime = (reference: TypeReference) => lifetimeOf(types, reference);
  return (register) => {
    const entry = code.registers[register];
    return entry !== undefined && !transients.has(register) && ownsItsValue(entry, lifetime);
  };
}
