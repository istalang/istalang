/**
 * What a loop's turns bring back to its head (proposal 19, Rule 2): what holds there is what holds
 * before the loop joined with what each turn ends with, a fixpoint, found by checking the body
 * again until no loop's turns bring back more than its head assumed.
 *
 * - A body's first check assumes a loop's head holds what holds before it. Each check of a loop
 *   joins what its turns bring back (its body's end, its `continue`s) into what the body's next
 *   check carries to its head. A check in which every loop's turns kept what its head assumed is
 *   settled, and is the one kept. What a head assumes only ever widens, within the types its values
 *   are declared with, so checks settle.
 * - Nothing is carried of a type holding an inference variable, which belongs to the check that
 *   made it: the next check's head knows nothing of that value.
 * - Past `settlingChecks`, the body is checked once more with each loop's head knowing nothing of
 *   a `let` the loop changes, which needs no fixpoint.
 */

import type { VariableEntity } from '../../../binder/entities.ts';
import type { Loop } from '../../../syntax/statements/index.ts';
import type { Facts, Known } from '../../contexts/narrowing.ts';
import type { AlgebraRules } from '../../types/algebra/algebra-rules.ts';
import { mentionsAnyVariable } from '../../types/inference/variables.ts';
import { joinFacts, sameFacts } from './facts.ts';

/** How many checks of a body may assume what its loops' turns bring back, before one forgets it. */
const settlingChecks = 5;

/** What each loop's turns brought back in the checks of one body so far, for the one checked now. */
export class LoopTurns {
  readonly #rules: AlgebraRules;
  readonly #carried: ReadonlyMap<Loop, Facts>;
  /** Which check of the body this is, from 1. */
  readonly #check: number;
  readonly #brought = new Map<Loop, Facts>();
  #settled = true;

  private constructor(rules: AlgebraRules, carried: ReadonlyMap<Loop, Facts>, check: number) {
    this.#rules = rules;
    this.#carried = carried;
    this.#check = check;
  }

  /** The turns of a body's first check, which assumes each loop's head holds what holds before it. */
  static first(rules: AlgebraRules): LoopTurns {
    return new LoopTurns(rules, new Map(), 1);
  }

  /**
   * What holds at `loop`'s head, `entry` holding before it: `entry` joined with what its turns
   * brought back; in the last check, `entry` forgetting what the loop changes (`forgetChanges`).
   */
  head(loop: Loop, entry: Facts, forgetChanges: (entry: Facts) => Facts): Facts {
    if (this.#forgets) {
      return forgetChanges(entry);
    }
    const back = this.#carried.get(loop);
    return back === undefined ? entry : joinFacts([entry, back], this.#rules);
  }

  /** Notes that `loop`'s turns, checked from `head`, bring back `backs`. */
  turned(loop: Loop, head: Facts, backs: readonly Facts[]): void {
    if (this.#forgets) {
      return;
    }
    const back = joinFacts(backs, this.#rules);
    if (!sameFacts(joinFacts([head, back], this.#rules), head)) {
      this.#settled = false;
    }
    const before = this.#brought.get(loop) ?? this.#carried.get(loop);
    const brought = before === undefined ? back : joinFacts([before, back], this.#rules);
    this.#brought.set(loop, withoutVariables(brought));
  }

  /** Whether every loop's turns kept what its head assumed: this check is the body's. */
  get settled(): boolean {
    return this.#settled;
  }

  /** The turns of the body's next check, carrying what this one's brought back. */
  next(): LoopTurns {
    const carried = new Map([...this.#carried, ...this.#brought]);
    return new LoopTurns(this.#rules, carried, this.#check + 1);
  }

  /** Whether this check is past those that may settle, so its loops' heads forget what they change. */
  get #forgets(): boolean {
    return this.#check > settlingChecks;
  }
}

/**
 * What `check` gives once the loop turns it checks with settle: checked again from what the last
 * check's turns brought back while they don't, its result kept only once they do; `tentatively`
 * runs one check, keeping what it notes only where `keeps` says it is kept.
 */
export function settledChecks<Result>(
  rules: AlgebraRules,
  tentatively: (work: () => Result, keeps: () => boolean) => Result,
  check: (turns: LoopTurns) => Result,
): Result {
  const from = (turns: LoopTurns): Result => {
    const result = tentatively(
      () => check(turns),
      () => turns.settled,
    );
    return turns.settled ? result : from(turns.next());
  };
  return from(LoopTurns.first(rules));
}

/** `facts`, knowing nothing of a value whose type holds an inference variable. */
function withoutVariables(facts: Facts): Facts {
  const known = new Map<VariableEntity, ReadonlyMap<string, Known>>();
  for (const [root, paths] of facts.known) {
    const kept = new Map([...paths].filter(([, each]) => !mentionsAnyVariable(each.type)));
    if (kept.size > 0) {
      known.set(root, kept);
    }
  }
  return { reachable: facts.reachable, known };
}
