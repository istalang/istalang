/**
 * The reads narrowing narrowed, each with the type its value was declared with, kept per pass as
 * every record of a node is (../../contexts/passes/passes.ts): a read records what it read, never
 * the facts, and flow reads what its value holds there through a member step from the declared
 * type. A read of an enum's value its tests ruled variants out of records the variants it may hold,
 * which what reads it (a member's read, a `match`) reads after.
 *
 * A read is keyed by itself: a name, a namespace's member's access, a stored field's or a tuple
 * item's read; asked through parentheses. A read a call then took whole, as declared, records that
 * instead, so it reads as narrowing nothing.
 */

import type { MemberAccess } from '../../../syntax/expressions/access/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../syntax/expressions/index.ts';
import type { TupleElement } from '../../../syntax/expressions/literals/tuples.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { Variants } from '../../contexts/narrowing-facts.ts';
import type { Pass, Passes, PassTable } from '../../contexts/passes/passes.ts';
import type { Type } from '../../types/type/index.ts';

/** A read narrowing may narrow: a name, a namespace's member's access, or a part's read. */
type NarrowedRead = Identifier | MemberAccess | TupleElement;

/** A read narrowing narrowed: the type its value was declared with, the variants it may hold. */
interface Narrowed {
  readonly kind: 'narrowed';
  readonly declared?: Type | undefined;
  readonly variants?: Variants | undefined;
}

/** What a read records: narrowed, or passed whole after all, which narrows nothing. */
type ReadRecord = Narrowed | { readonly kind: 'passedWhole' };

export class NarrowedReads {
  readonly #records: PassTable<NarrowedRead, ReadRecord>;

  constructor(passes: Passes) {
    this.#records = passes.table((record, by) =>
      record.kind === 'narrowed' && record.declared !== undefined
        ? { ...record, declared: by.type(record.declared) }
        : record,
    );
  }

  /** Records that narrowing narrowed `read`, a read of a value declared as `declared`. */
  record(read: NarrowedRead, declared: Type): void {
    this.#records.set(read, { ...this.#narrowed(read), kind: 'narrowed', declared });
  }

  /** Records that `read` reads a value of an enum that may hold only `variants`. */
  recordVariants(read: NarrowedRead, variants: Variants): void {
    this.#records.set(read, { ...this.#narrowed(read), kind: 'narrowed', variants });
  }

  /**
   * Records that a call took `read` whole, as declared (narrowing's `passWhole`): it narrows
   * nothing after all, of its type or of its variants.
   */
  passedWhole(read: Expression): void {
    const bare = narrowedRead(read);
    if (bare !== undefined) {
      this.#records.set(bare, { kind: 'passedWhole' });
    }
  }

  /** The variants the value `read` reads may hold, where it records them. */
  variantsOf(read: Expression, pass?: Pass): Variants | undefined {
    return this.#narrowed(read, pass)?.variants;
  }

  /** The type the value `read` reads was declared with, where narrowing narrowed the read. */
  narrowedFrom(read: Expression, pass?: Pass): Type | undefined {
    return this.#narrowed(read, pass)?.declared;
  }

  #narrowed(read: Expression, pass?: Pass): Narrowed | undefined {
    const bare = narrowedRead(read);
    const record = bare === undefined ? undefined : this.#records.get(bare, pass);
    return record?.kind === 'narrowed' ? record : undefined;
  }
}

/** `read` through parentheses, where it is a read narrowing may narrow. */
function narrowedRead(read: Expression): NarrowedRead | undefined {
  const bare = unparenthesized(read);
  return bare.kind === 'Identifier' || bare.kind === 'MemberAccess' || bare.kind === 'TupleElement'
    ? bare
    : undefined;
}
