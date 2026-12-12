/**
 * What a lent reference holds (proposal 25B, rule 7; ../holders/lifetimes/lends.ts): the containers
 * its place stands in, which the live path must still reach at every access through it.
 */

import type { CompositeValue } from '../../../definition/values/values.ts';

/**
 * The containers a lent reference's place stands in, one per step of its path, from its cell's
 * value down, each held while the lend lasts. A write through a lend that copies one moves its
 * hold to the copy, so the nodes stay those the live path reaches.
 */
export class Lend {
  readonly held: CompositeValue[];

  constructor(held: CompositeValue[]) {
    this.held = held;
  }
}
