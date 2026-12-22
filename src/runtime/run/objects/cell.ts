/**
 * A cell holds one value: a variable passed by `&` or captured (§7.3, §6.4), a transient's (§7.1),
 * or the struct behind a shared struct's handle (§5.4), whose declared `dispose` runs as it goes.
 *
 * Whether its holders are counted follows from its shared struct, so no maker says it and no
 * snapshot keeps it, which another program's types could make false. Nor does anything say whether
 * its value is counted: letting go of a plain one does nothing (../holders/lifetimes/).
 */

import type { RunType } from '../../../definition/tables/types.ts';
import type { Value } from '../../../definition/values/values.ts';
import { RunObject } from './run-object.ts';

export class Cell extends RunObject {
  value: Value;
  /**
   * The shared struct it is the value of, by type entry, whose declared `dispose` (§16) runs as it
   * is let go of; absent for a variable's or a transient's cell.
   */
  readonly shared: number | undefined;

  /** A cell holding `value`, of the shared struct `shared` of `types` if of one. */
  constructor(id: number, value: Value, types: readonly RunType[], shared?: number) {
    super(id, cellCounted(types, shared));
    this.value = value;
    this.shared = shared;
  }
}

/**
 * Whether a cell's holders are counted, as `lifetimeOf` says of its register's type
 * (definition/tables/type-facts.ts): always a variable's or a transient's; a shared struct's, of type
 * entry `shared`, where a value of it may reach a disposable.
 */
function cellCounted(types: readonly RunType[], shared: number | undefined): boolean {
  return shared === undefined || types[shared]?.disposable === true;
}
