/**
 * What an unknown call relies on (design.md §5.5): the inputs it isn't given sharing nothing with
 * those it is, a separation the callee's callers are required to see to, reported as one.
 */

import { describe, expect, it } from 'vitest';
import { findingsIn } from '../lifetimes.test-kit.ts';

/** A link no function value may hold, and a shelf holding one, as `putOn` puts it. */
const shelf = [
  'shared struct Lease { n: Int }',
  'fn dispose(self: Lease): ()',
  'shared struct Link { lease: Lease? = none, next: Link? = none }',
  'shared struct Shelf { item: Link? = none }',
  'ista fn putOn(shelf: Shelf, link: Link) -> Int:',
  '  shelf->item = link',
  '  0',
];

/** A callee re-reading the shelf after an unknown call, so it relies on the two sharing nothing. */
const staleRead = [
  'ista fn staleRead(f: ista fn() -> Int, shelf: Shelf, y: Link):',
  '  _ = f()',
  '  y->next = shelf->item',
  'ista fn relayRead(f: ista fn() -> Int, shelf: Shelf, y: Link): staleRead(f, shelf, y)',
];

describe('separation', () => {
  it('reports the separations a relayed callee relies on, apart from its writes', () => {
    const source = [
      ...shelf,
      ...staleRead,
      'ista fn subject():',
      '  const y = new Link{lease: new Lease{n: 5}}',
      '  const w = new Link{next: y}',
      '  const shelf = new Shelf{}',
      '  relayRead(ista fn(): putOn(shelf, w), shelf, y)',
    ].join('\n');
    expect(findingsIn(source)).toEqual(['16:separation', '16:separation']);
  });
});
