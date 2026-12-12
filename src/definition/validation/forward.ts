/**
 * What the code verifiers share (ownership.ts, lends.ts): one forward analysis over a code entry's
 * paths to a fixpoint, and the walk of what a borrowed register borrows from.
 *
 * - **Each instruction is judged on its last visit,** at the state the analysis settles on for it,
 *   so an issue a first, partial visit found never stands.
 * - **A conditional write** (`taken`) reaches its label with a state of its own: going on past it,
 *   the instruction's other successors see the plain one.
 * - **Joining** is the verifier's: a state reached anew is judged again; where paths reaching one
 *   instruction can't be joined, the join names why, beside the instruction they came from.
 */

import { memo } from '../../foundation/structures/memo/index.ts';
import { borrowSourceOf, type Instruction, successorsOf } from '../instructions/instruction.ts';
import type { Register } from '../operands.ts';
import { type CodeFunction, transientRegistersOf } from '../tables/functions.ts';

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
 * What each borrowed register of `code` borrows from, as the instructions writing it say: a part's
 * value, a place's root, what a lend refers into. A parameter, a capture and what the run lends
 * (the closure, the call, a transient's cell) borrow from the caller, which holds them throughout.
 */
export function borrowSources(code: CodeFunction): ReadonlyMap<Register, readonly Register[]> {
  const sources = new Map<Register, Register[]>();
  for (const instruction of code.instructions) {
    const source = borrowSourceOf(instruction);
    if (source !== undefined && code.registers[source.dst]?.borrowed === true) {
      memo(sources, source.dst, () => []).push(source.from);
    }
  }
  return sources;
}

/**
 * The owning registers `register` borrows from, at any depth of borrows of borrows, each once;
 * none for an owning one. `tracked` says which registers own.
 */
export function ownersOf(
  register: Register,
  sources: ReadonlyMap<Register, readonly Register[]>,
  tracked: (register: Register) => boolean,
): readonly Register[] {
  const owners = new Set<Register>();
  const seen = new Set<Register>();
  const pending = [...(sources.get(register) ?? [])];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (!seen.has(next)) {
      seen.add(next);
      if (tracked(next)) {
        owners.add(next);
      } else {
        pending.push(...(sources.get(next) ?? []));
      }
    }
  }
  return [...owners];
}

/** Whether a register of `code` owns its value: neither borrowed nor a transient's, whose cell the run keeps. */
export function owningIn(code: CodeFunction): (register: Register) => boolean {
  const transients = new Set<Register>(transientRegistersOf(code));
  return (register) => !(transients.has(register) || code.registers[register]?.borrowed === true);
}
