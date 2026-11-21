/**
 * Whether a set of a body local's uses leaves it one type (proposal 21, Rule 3), as the system
 * itself would decide it, so a report of uses that disagree names them by the one definition: each
 * use's bound added in turn as the store checks bounds against each other (../bounds.ts), then the
 * variable settled as settling settles one (../settle.ts `settleOne`). A use's call is dropped, so
 * every bound is checked against every other, as the uses of one local are.
 */

import type { OpenKey } from '../../type/index.ts';
import type { BoundStore } from '../bounds.ts';
import { type Settling, type SettlingView, settleOne } from '../settle.ts';
import type { SystemReading } from '../system-reading.ts';
import { type BoundUse, usesIn } from '../variable-bounds.ts';

/** The uses that bound `variable` in `reading`, each bound in its role, the refused among them. */
export function usesOf(reading: SystemReading, variable: OpenKey): readonly BoundUse[] {
  return [...usesIn(reading.boundsOf(variable)), ...reading.refusedOf(variable)];
}

/**
 * Whether `uses`, added to `store` as bounds of `variable` in their roles, agree and settle it as
 * `settling` says, the local's own (a mark's least allowed, a default).
 */
export function settlesOn(
  { store, view }: { readonly store: BoundStore; readonly view: SettlingView },
  variable: OpenKey,
  uses: readonly BoundUse[],
  settling: Settling,
): boolean {
  const added = uses.every((use) => {
    if (use.role === 'lower') {
      return store.addLower(variable, { ...use.bound, by: undefined });
    }
    const bound = { ...use.bound, by: undefined };
    return use.role === 'upper' ? store.addUpper(variable, bound) : store.addEqual(variable, bound);
  });
  return added && settleOne(variable, new Map(), view, settling) !== undefined;
}
