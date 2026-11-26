/**
 * The reads narrowing narrowed, each with the type its value was declared with, kept per pass as
 * every record of a node is (../../contexts/passes.ts): a read records what it read, never the
 * facts, and flow reads what its value holds there through a member step from the declared type.
 * A read of an enum's value its tests ruled variants out of records the variants it may hold, which
 * what reads it (a member's read, a `match`) reads after.
 *
 * A read is keyed by itself: a name, a namespace's member's access, a stored field's or a tuple
 * item's read; asked through parentheses.
 */

import type { Expression, MemberAccess, TupleElement } from '../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../syntax/expressions/readings.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { Variants } from '../../contexts/narrowing.ts';
import type { Pass, Passes, PassTable } from '../../contexts/passes.ts';
import type { Type } from '../../types/type/index.ts';
import { provenVariantOf } from './variants.ts';

/** A read narrowing may narrow: a name, a namespace's member's access, or a part's read. */
type NarrowedRead = Identifier | MemberAccess | TupleElement;

export class NarrowedReads {
  readonly #declared: PassTable<NarrowedRead, Type>;
  readonly #variants: PassTable<NarrowedRead, Variants>;

  constructor(passes: Passes) {
    this.#declared = passes.table((type, by) => by.type(type));
    this.#variants = passes.table();
  }

  /** Records that narrowing narrowed `read`, a read of a value declared as `declared`. */
  record(read: NarrowedRead, declared: Type): void {
    this.#declared.set(read, declared);
  }

  /** Records that `read` reads a value of an enum that may hold only `variants`. */
  recordVariants(read: NarrowedRead, variants: Variants): void {
    this.#variants.set(read, variants);
  }

  /** The variants the value `read` reads may hold, where it records them. */
  variantsOf(read: Expression, pass?: Pass): Variants | undefined {
    const bare = narrowedRead(read);
    return bare === undefined ? undefined : this.#variants.get(bare, pass);
  }

  /** The one variant tests proved the value `read` reads holds, where it records one. */
  provenVariantOf(read: Expression, pass?: Pass): string | undefined {
    return provenVariantOf(this.variantsOf(read, pass));
  }

  /**
   * The type the value `read` reads was declared with, where narrowing narrowed the read. A read a
   * call then took whole reads its declared type after all (narrowing's `passWhole`), which flow
   * reads as narrowing nothing.
   */
  narrowedFrom(read: Expression, pass?: Pass): Type | undefined {
    const bare = narrowedRead(read);
    return bare === undefined ? undefined : this.#declared.get(bare, pass);
  }
}

/** `read` through parentheses, where it is a read narrowing may narrow. */
function narrowedRead(read: Expression): NarrowedRead | undefined {
  const bare = unparenthesized(read);
  return bare.kind === 'Identifier' || bare.kind === 'MemberAccess' || bare.kind === 'TupleElement'
    ? bare
    : undefined;
}
