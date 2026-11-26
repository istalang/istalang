/**
 * The reads narrowing narrowed, each with the type its value was declared with, kept per pass as
 * every record of a node is (../../contexts/passes.ts): a read records what it read, never the
 * facts, and flow reads what its value holds there through a member step from the declared type.
 *
 * A read is keyed by itself: a name, a namespace's member's access, a stored field's or a tuple
 * item's read; asked through parentheses.
 */

import type { Expression, MemberAccess, TupleElement } from '../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../syntax/expressions/readings.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { Pass, Passes, PassTable } from '../../contexts/passes.ts';
import type { Type } from '../../types/type/index.ts';

/** A read narrowing may narrow: a name, a namespace's member's access, or a part's read. */
type NarrowedRead = Identifier | MemberAccess | TupleElement;

export class NarrowedReads {
  readonly #declared: PassTable<NarrowedRead, Type>;

  constructor(passes: Passes) {
    this.#declared = passes.table((type, by) => by.type(type));
  }

  /** Records that narrowing narrowed `read`, a read of a value declared as `declared`. */
  record(read: NarrowedRead, declared: Type): void {
    this.#declared.set(read, declared);
  }

  /**
   * The type the value `read` reads was declared with, where narrowing narrowed the read. A read a
   * call then took whole reads its declared type after all (narrowing's `passWhole`), which flow
   * reads as narrowing nothing.
   */
  narrowedFrom(read: Expression, pass?: Pass): Type | undefined {
    const bare = unparenthesized(read);
    return bare.kind === 'Identifier' ||
      bare.kind === 'MemberAccess' ||
      bare.kind === 'TupleElement'
      ? this.#declared.get(bare, pass)
      : undefined;
  }
}
