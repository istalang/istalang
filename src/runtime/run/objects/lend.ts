/**
 * What a lent reference holds (proposal 25B, rule 7; ../holders/lifetimes/lends.ts): the containers
 * its place stands in below the lend it was made from.
 */

import type { CompositeValue } from '../../../definition/values/values.ts';

/**
 * The containers a lent reference's place stands in, one per step of its own path, from the place
 * of the lend it was made from (`outer`), or its cell's value, down, each held while the lend
 * lasts; the outer lend holds those above. A write through a lend that copies one moves its hold
 * to the copy, so the nodes stay those the live path reaches; one the checker missed breaks it
 * (../holders/lifetimes/lends.ts).
 */
export class Lend {
  readonly held: CompositeValue[];
  readonly outer: Lend | undefined;

  /** How many steps of a path from the cell down it and its outer lends hold the containers of: those above its place. */
  readonly reach: number;

  constructor(held: CompositeValue[], outer: Lend | undefined) {
    this.held = held;
    this.outer = outer;
    this.reach = (outer?.reach ?? 0) + held.length;
  }
}
