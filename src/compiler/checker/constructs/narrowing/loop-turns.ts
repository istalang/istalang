/**
 * What a loop's turns bring back to its head (proposal 19, Rule 2): what holds there is what holds
 * before the loop joined with what each turn ends with, a fixpoint, found by checking the body
 * again until no loop's turns bring back more than its head assumed.
 *
 * - A body's first check assumes a loop's head holds what holds before it. Each check of a loop
 *   joins what its turns bring back (its body's end, its `continue`s) into what the body's next
 *   check carries to its head. A check in which every loop's turns kept what its head assumed is
 *   settled, and is the one kept. What a head assumes only ever widens.
 * - Nothing is carried of a type holding an inference variable, which belongs to the check that
 *   made it: the next check's head knows nothing of that value.
 * - A loop whose turns widened its head in more than `headWidenings` checks has its head know nothing of a
 *   `let` it changes from then on, which every turn keeps: each check that doesn't settle widens
 *   some loop's head, so a body's checks are bounded even where widening would go on.
 */

import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { Loop } from '../../../syntax/statements/loops.ts';
import type { Facts, Known } from '../../contexts/narrowing-facts.ts';
import type { AlgebraRules } from '../../types/algebra/algebra-rules.ts';
import { mentionsAnyVariable } from '../../types/inference/variables.ts';
import { joinFacts, sameFacts } from './facts.ts';

/**
 * How many checks a loop's turns may widen what its head knows in, before its head knows only the
 * declared types of the `let`s it changes.
 */
const headWidenings = 5;

/** What one loop's turns brought back so far, and in how many checks it widened its head. */
interface Brought {
  readonly back: Facts;
  readonly widenings: number;
}

/** What each loop's turns brought back in the checks of one body so far, for the one checked now. */
export class LoopTurns {
  readonly #rules: AlgebraRules;
  readonly #carried: ReadonlyMap<Loop, Brought>;
  readonly #brought = new Map<Loop, Brought>();
  #settled = true;

  private constructor(rules: AlgebraRules, carried: ReadonlyMap<Loop, Brought>) {
    this.#rules = rules;
    this.#carried = carried;
  }

  /** The turns of a body's first check, which assumes each loop's head holds what holds before it. */
  static first(rules: AlgebraRules): LoopTurns {
    return new LoopTurns(rules, new Map());
  }

  /**
   * What holds at `loop`'s head, `entry` holding before it: `entry` joined with what its turns
   * brought back; once they widened it more than `headWidenings` times, `entry` forgetting what the loop
   * changes (`forgetChanges`), which any turn keeps.
   */
  head(loop: Loop, entry: Facts, forgetChanges: (entry: Facts) => Facts): Facts {
    const carried = this.#carried.get(loop);
    if (carried === undefined) {
      return entry;
    }
    return widenedOut(carried)
      ? forgetChanges(entry)
      : joinFacts([entry, carried.back], this.#rules);
  }

  /** Notes that `loop`'s turns, checked from `head`, bring back `backs`. */
  turned(loop: Loop, head: Facts, backs: readonly Facts[]): void {
    const carried = this.#carried.get(loop);
    if (carried !== undefined && widenedOut(carried)) {
      return;
    }
    const back = joinFacts(backs, this.#rules);
    const widens = !sameFacts(joinFacts([head, back], this.#rules), head);
    if (widens) {
      this.#settled = false;
    }
    // A loop checked in several passes of a field loop widens once per check of the body.
    const before = carried?.widenings ?? 0;
    const earlier = this.#brought.get(loop);
    const widened = widens || (earlier !== undefined && earlier.widenings > before);
    const kept = earlier?.back ?? carried?.back;
    this.#brought.set(loop, {
      back: withoutVariables(kept === undefined ? back : joinFacts([kept, back], this.#rules)),
      widenings: widened ? before + 1 : before,
    });
  }

  /** Whether every loop's turns kept what its head assumed: this check is the body's. */
  get settled(): boolean {
    return this.#settled;
  }

  /** The turns of the body's next check, carrying what this one's brought back. */
  next(): LoopTurns {
    return new LoopTurns(this.#rules, new Map([...this.#carried, ...this.#brought]));
  }
}

/** Whether a loop's turns widened its head more often than they may (`headWidenings`). */
function widenedOut(carried: Brought): boolean {
  return carried.widenings > headWidenings;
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
