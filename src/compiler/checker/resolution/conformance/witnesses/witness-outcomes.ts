/**
 * What a witness search finds, and the state it carries down the active stack (../conformance.ts,
 * §8.1, §8.2): a witness, or why there is none. A search that fails has reported why at its use
 * site already; one reaching the depth bound counts as endless, which the root reports as such.
 *
 * - A search judges each goal once (`SearchGoals`): wrappers meeting a trait through the same
 *   trait bound on what they wrap ask the same goals at every level, which would cost exponentially
 *   in their nesting. A search lives for one root check, so what it keeps is read inside the entry
 *   that asked (structures/entries), never across entries.
 * - A struct-constraint, union-member or derived-codec goal reached again while it runs counts as
 *   met (coinductive): a hypothesis. A trait goal a witness's candidate bounds reach while it runs
 *   counts as unmet (`witnessesUnlessRunning`): that candidate's instantiation would reach it again
 *   and never end. What a goal finds while a hypothesis holds is provisional until the goal holding
 *   it ends. Ended as assumed, what rested on it rests on what that goal rested on, or on nothing;
 *   ended otherwise, everything found while it ran is dropped, being found under a falsehood. A
 *   goal is kept by the lowest hypothesis it rests on, as Tarjan's lowlink.
 * - A goal running when the search reaches the depth bound keeps nothing: what it found depends on
 *   how deep it was asked. Otherwise an answer doesn't, so a goal's answer serves it at any depth.
 * - A search choosing the witness of a requirement with type parameters of its own carries them
 *   (`Search.own`, own-parameters.ts), since what each meets depends on what the requirement's
 *   trait is mapped by.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Asking, TraitGoal } from '../../../contexts/goals.ts';
import { type Failure, isFailure } from '../../../contexts/goals.ts';
import type { UseSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { ResolvedCall, Witness } from '../../../surface/calls/resolved-call.ts';
import { byMeaning, type KeyStyle, shapeKey } from '../../../types/conditions/condition/keys.ts';
import type { TypeKeys } from '../../../types/identity/type-keys/index.ts';
import { boundKeyOf } from '../../../types/identity/type-keys/structure.ts';
import type { Substitution } from '../../../types/parts/substitution.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Shape } from '../../../types/type/conditions/conditions.ts';
import type { EndlessSearch, Shortfall } from '../../../types/type/conditions/shortfalls.ts';
import type { FieldMember, TraitBound, Type } from '../../../types/type/index.ts';
import { traitNameOf } from '../../../types/type/traits/trait.ts';
import { nestedShortfalls } from '../shortfalls/standing.ts';

/** How deeply witness searches nest before one counts as endless. */
export const maximumDepth = 16;

/**
 * What searching for a single required function's witness found: the call, nothing declared
 * (`none`), several candidates tying (`ambiguous`), a declared function giving another result
 * (`wrongResult`), or a declared function whose own instantiation failed (`failed` / `endless`).
 */
export type WitnessOutcome =
  | { readonly kind: 'call'; readonly call: ResolvedCall }
  | { readonly kind: 'none' }
  | { readonly kind: 'ambiguous' }
  | { readonly kind: 'unconfined'; readonly witness: FunctionDeclaration }
  | { readonly kind: 'unprovidedContext'; readonly field: FieldMember }
  | { readonly kind: 'wrongResult'; readonly required: Type; readonly given: Type }
  | { readonly kind: 'failed' }
  | { readonly kind: 'endless' };

/** The state threaded down one conformance search: how deep it is, and the goals it judges. */
export interface Search {
  readonly depth: number;
  readonly goals: SearchGoals;
  /** The type parameters of the requirements whose witnesses it is choosing (the banner). */
  readonly own?: OwnParameters | undefined;
}

/**
 * The type parameters of the requirements a search is choosing witnesses of, each with what its
 * requirement's trait is mapped by and the key telling that mapping's goals from another's;
 * `apart` for one two mappings met in (own-parameters.ts).
 */
export type OwnParameters = ReadonlyMap<TypeBinder, MappedBounds | 'apart'>;

/** What a requirement's trait is mapped by, for its own parameters' bounds, and that as a key. */
export interface MappedBounds {
  readonly mapping: Substitution;
  readonly key: string;
}

/** A fresh search at the root of a conformance check. */
export function startSearch(): Search {
  return { depth: 0, goals: new SearchGoals() };
}

/** `search` one level deeper, sharing its goals. */
export function deeper(search: Search): Search {
  return { ...search, depth: search.depth + 1 };
}

/** What a search finds at the depth bound: endless, keeping nothing the goals running found. */
export function boundReached(search: Search): WitnessOutcome {
  search.goals.reachedBound();
  return { kind: 'endless' };
}

/**
 * What a goal found: a trait's witnesses, or what a type lacks for a goal met through its parts (a
 * trait through a union's members or a derived codec's fields, a shape through its fields).
 */
type Answer =
  | { readonly kind: 'witnesses'; readonly witnesses: readonly Witness[] | Failure }
  | { readonly kind: 'lack'; readonly lack: Shortfall | undefined };

/** An answer a search keeps, with the index of the running goal whose hypothesis it rests on. */
interface Kept {
  readonly answer: Answer;
  readonly restsOn: number | undefined;
}

/** A goal running in a search. */
interface RunningGoal {
  readonly key: string;
  readonly index: number;
  /** How many kept answers were provisional when it started. */
  readonly provisionalBefore: number;
  /**
   * The lowest index of a running goal whose hypothesis what it found rests on; its own if none.
   */
  lowest: number;
  /** What a goal inside it took it as, if any: one goal is only ever taken one way. */
  assumed: 'met' | 'unmet' | undefined;
  /** Whether the search reached the depth bound while it ran. */
  bounded: boolean;
}

/** The goals one search judges: the answers it keeps, and the goals running, outermost first. */
export class SearchGoals {
  readonly #kept = new Map<string, Kept>();
  /** The keys of kept answers resting on a hypothesis, in the order found. */
  readonly #provisional: string[] = [];
  readonly #running: RunningGoal[] = [];

  /** The witnesses of the trait goal `key`: kept, or `find`'s with the goal running. */
  witnesses(key: string, find: () => readonly Witness[] | Failure): readonly Witness[] | Failure {
    return witnessesIn(this.#solve(`meets ${key}`, () => true, witnessesFound(find)));
  }

  /** `witnesses`, finding a failure again so that the site asking reports why. */
  witnessesReported(
    key: string,
    find: () => readonly Witness[] | Failure,
  ): readonly Witness[] | Failure {
    const met = (answer: Answer) => answer.kind === 'witnesses' && !isFailure(answer.witnesses);
    return witnessesIn(this.#solve(`meets ${key}`, met, witnessesFound(find)));
  }

  /** `witnesses`, failing for the trait goal `key` while it runs (the banner). */
  witnessesUnlessRunning(
    key: string,
    find: () => readonly Witness[] | Failure,
  ): readonly Witness[] | Failure {
    return this.#assumedWhileRunning(`meets ${key}`, 'unmet')
      ? 'failed'
      : this.witnesses(key, find);
  }

  /**
   * What a type lacks for the goal `key` it meets through its parts, `step`'s; none while it runs
   * (coinductive).
   */
  lack(key: string, step: () => Shortfall | undefined): Shortfall | undefined {
    const lacking = `lacks ${key}`;
    if (this.#assumedWhileRunning(lacking, 'met')) {
      return undefined;
    }
    const answer = this.#solve(
      lacking,
      () => true,
      () => ({ kind: 'lack', lack: step() }),
    );
    return answer.kind === 'lack' ? answer.lack : unreachable(`${key} is no goal a type lacks.`);
  }

  /** Marks every goal running as having reached the depth bound. */
  reachedBound(): void {
    for (const goal of this.#running) {
      goal.bounded = true;
    }
  }

  /** Whether `key` runs, then taken as `assumed` by the goal running now: a hypothesis. */
  #assumedWhileRunning(key: string, assumed: 'met' | 'unmet'): boolean {
    const running = this.#running.findLast((goal) => goal.key === key);
    if (running === undefined) {
      return false;
    }
    running.assumed = assumed;
    this.#restOn(running.index);
    return true;
  }

  /** The kept answer of `key` that `reusable` accepts, or `run`'s with `key` running. */
  #solve(key: string, reusable: (answer: Answer) => boolean, run: () => Answer): Answer {
    const kept = this.#kept.get(key);
    if (kept !== undefined && reusable(kept.answer)) {
      if (kept.restsOn !== undefined) {
        this.#restOn(kept.restsOn);
      }
      return kept.answer;
    }
    const index = this.#running.length;
    const goal: RunningGoal = {
      key,
      index,
      provisionalBefore: this.#provisional.length,
      lowest: index,
      assumed: undefined,
      bounded: false,
    };
    this.#running.push(goal);
    let answer: Answer;
    try {
      answer = run();
    } finally {
      this.#running.pop();
    }
    this.#end(key, goal, answer);
    return answer;
  }

  /** Makes what the goal running now found rest on the hypothesis of the goal at `index`. */
  #restOn(index: number): void {
    const top = this.#running.at(-1) ?? unreachable('A hypothesis held outside every goal.');
    top.lowest = Math.min(top.lowest, index);
  }

  /**
   * Settles what `goal` found while it ran, and keeps its own answer unless the bound tainted it.
   */
  #end(key: string, goal: RunningGoal, answer: Answer): void {
    const parent = this.#running.at(-1);
    if (parent !== undefined) {
      parent.lowest = Math.min(parent.lowest, goal.lowest);
    }
    const met =
      answer.kind === 'witnesses' ? !isFailure(answer.witnesses) : answer.lack === undefined;
    const falsified =
      goal.assumed !== undefined && (goal.bounded || met !== (goal.assumed === 'met'));
    for (const [each, found, restsOn] of this.#provisionalSince(goal)) {
      if (falsified) {
        this.#kept.delete(each);
      } else if (restsOn < goal.index) {
        this.#provisional.push(each);
      } else {
        this.#keep(each, found, goal);
      }
    }
    if (!goal.bounded) {
      this.#keep(key, answer, goal);
    }
  }

  /** The answers found since `goal` started that still rest on a hypothesis, each once. */
  #provisionalSince(goal: RunningGoal): readonly (readonly [string, Answer, number])[] {
    return [...new Set(this.#provisional.splice(goal.provisionalBefore))].flatMap((each) => {
      const kept = this.#kept.get(each);
      return kept?.restsOn === undefined ? [] : [[each, kept.answer, kept.restsOn] as const];
    });
  }

  /** Keeps `answer` of `key` resting on what `goal`, ending, rested on below itself. */
  #keep(key: string, answer: Answer, goal: RunningGoal): void {
    const restsOn = goal.lowest < goal.index ? goal.lowest : undefined;
    this.#kept.set(key, { answer, restsOn });
    if (restsOn !== undefined) {
      this.#provisional.push(key);
    }
  }
}

function witnessesFound(find: () => readonly Witness[] | Failure): () => Answer {
  return () => ({ kind: 'witnesses', witnesses: find() });
}

function witnessesIn(answer: Answer): readonly Witness[] | Failure {
  return answer.kind === 'witnesses' ? answer.witnesses : unreachable('A goal found no witnesses.');
}

/** Reports an endless conformance search at `site` when `search` is at the root. */
export function endlessAt(
  site: UseSite,
  search: Search,
  type: Type,
  traitBound: TraitBound,
): Failure {
  if (search.depth === 0) {
    const trait = traitNameOf(traitBound.trait);
    site.report((at) => checkerDiagnostics.endlessConformance(at, typeText(type), trait));
  }
  return 'endless';
}

/**
 * Builds the `Asking` helper for `site` and `search` from `check`, which runs a deeper trait search
 * and returns its outcome.
 */
export function askingWith(
  site: UseSite,
  search: Search,
  check: (type: Type, traitBound: TraitBound) => readonly Witness[] | Failure,
): Asking {
  const { checker } = site;
  const keys = checker.typeKeys;
  return {
    checker,
    trait: check,
    enter: (type: Type, goal: TraitBound | Shape, step: () => Shortfall | undefined) =>
      search.goals.lack(goalKey(keys, type, goal), step),
  };
}

/**
 * The key of `type` meeting `goal`, a trait or a shape, in `style`: by meaning by default, as
 * spelled where what is kept is spelled through it (root-goals.ts).
 */
export function goalKey(
  keys: TypeKeys,
  type: Type,
  goal: TraitBound | Shape,
  style: KeyStyle = byMeaning,
): string {
  const goalText =
    'trait' in goal ? boundKeyOf(goal, keys.identityOf, style.type) : shapeKey(goal, style);
  return `${style.type(type)}:${goalText}`;
}

/**
 * The key of a trait goal, `goalKey`'s, apart for one only calls on its values need (`onValues`).
 */
export function traitGoalKey(
  keys: TypeKeys,
  { type, traitBound, onValues }: TraitGoalAsked,
  style?: KeyStyle,
): string {
  return `${onValues === true ? 'values ' : ''}${goalKey(keys, type, traitBound, style)}`;
}

/** A trait goal as a search asks it, `onValues` where only calls on its values need it. */
export type TraitGoalAsked = Omit<TraitGoal, 'onValues'> & { readonly onValues?: boolean };

/**
 * The search `shortfall` ran into its depth bound in, wherever it nests; undefined when it was
 * judged in full. Its tellers report it as such, never as a lack.
 */
export function endlessIn(shortfall: Shortfall): EndlessSearch | undefined {
  return shortfall.kind === 'endless'
    ? shortfall
    : nestedShortfalls(shortfall)
        .map(({ lacks }) => endlessIn(lacks))
        .find((each) => each !== undefined);
}
