/**
 * What solving a system settled its variables to (index.ts `solve`): each settled, left open to
 * stand for itself (a body's open locals', which only their uses settle, proposal 21 Rule 3), or
 * unsettled, a variable nothing could decide.
 */

import type { Substitution } from '../../parts/substitution.ts';
import type { OpenKey, Type } from '../../type/index.ts';
import { openKeyType } from '../../type/index.ts';
import {
  type SettlingOf,
  type SettlingView,
  settleAll,
  type UpperChoice,
} from '../settling/settle.ts';
import type { SystemReading } from '../system-reading.ts';
import { settledAmong, solvedIn } from './reading.ts';

export class Solution {
  readonly #settled: ReadonlyMap<OpenKey, Type>;
  /** The variables left open, which stand for themselves. */
  readonly open: ReadonlySet<OpenKey>;
  /** The upper bound Rule 4 settled each variable it settled on (settle.ts `UpperChoice`). */
  readonly upperChoices: ReadonlyMap<OpenKey, UpperChoice>;

  /**
   * Settles `variables` together but those of `open`, `given` taken as they are, each as
   * `settlingOf` says (settle.ts `settleAll`).
   */
  constructor(
    variables: Iterable<OpenKey>,
    {
      given,
      view,
      settlingOf,
    }: { given: Substitution; view: SettlingView; settlingOf: SettlingOf },
    open: ReadonlySet<OpenKey>,
  ) {
    const own = [...variables].filter((variable) => !open.has(variable));
    const { settled, upperChoices } = settleAll(own, given, view, {
      admits: (variable, type) => settlingOf(variable).admits(variable, type),
      widenJoin: (variable, type) => settlingOf(variable).widenJoin?.(variable, type) ?? type,
      defaultOf: (variable, found) => settlingOf(variable).defaultOf(variable, found),
    });
    for (const variable of open) {
      settled.set(variable, openKeyType(variable));
    }
    this.#settled = settled;
    this.open = open;
    this.upperChoices = upperChoices;
  }

  /** What each of `variables` settled to; one left out couldn't be. */
  among(variables: readonly OpenKey[]): ReadonlyMap<OpenKey, Type> {
    return settledAmong(this.#settled, variables);
  }

  /** Those of `variables` that couldn't be settled. */
  unsettledOf(variables: Iterable<OpenKey>): readonly OpenKey[] {
    return [...variables].filter((variable) => !this.#settled.has(variable));
  }

  /** `type` with every variable as solved, the error type for one that couldn't be. */
  solved(type: Type, reading: SystemReading): Type {
    return solvedIn(type, this.#settled, reading);
  }
}
