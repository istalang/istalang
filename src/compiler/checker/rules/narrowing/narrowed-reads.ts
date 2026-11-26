/**
 * The reads narrowing narrowed, each with the type its value was declared with, kept per pass as
 * every record of a node is (../../contexts/passes.ts): a read records what it read, never the
 * facts, and flow reads what its value holds there through a member step from the declared type.
 */

import type { Identifier } from '../../../syntax/tree/node.ts';
import type { Pass, Passes, PassTable } from '../../contexts/passes.ts';
import type { Type } from '../../types/type/index.ts';

export class NarrowedReads {
  readonly #declared: PassTable<Identifier, Type>;

  constructor(passes: Passes) {
    this.#declared = passes.table((type, by) => by.type(type));
  }

  /** Records that narrowing narrowed `read`, a name whose value was declared as `declared`. */
  record(read: Identifier, declared: Type): void {
    this.#declared.set(read, declared);
  }

  /**
   * The type the value `read` reads was declared with, where narrowing narrowed the read. A read a
   * call then took whole reads its declared type after all (narrowing's `passWhole`), which flow
   * reads as narrowing nothing.
   */
  narrowedFrom(read: Identifier, pass?: Pass): Type | undefined {
    return this.#declared.get(read, pass);
  }
}
