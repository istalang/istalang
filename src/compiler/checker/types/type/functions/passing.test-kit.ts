/**
 * Arbitraries over parameter passing (passing.ts): every passing, by reference and the four by
 * value, each the one object its constructor interns.
 */

import fc from 'fast-check';
import { byReference, byValueWith, type Passing } from './passing.ts';

/** Every passing a parameter may have. */
export const passingArbitrary: fc.Arbitrary<Passing> = fc.oneof(
  fc.constant<Passing>(byReference),
  fc.record({ mut: fc.boolean(), esc: fc.boolean() }).map(byValueWith),
);
