/**
 * Programs closing a cycle at run time through a fact a callee keeps across an unknown call it
 * makes, which code given that call changed: a part re-read, a value given back, a place given by
 * `&`. Only a separation the callee relies on rejects them, so each callee is reached through a
 * relay, past the producer's replay of a callback a direct call would apply (design.md §5.5).
 */

import type { CyclicCase } from './cyclic-case.ts';

/** Links no function value or future may hold, and a shelf holding one, as `putOn` puts it. */
export const shelf = [
  'shared struct Link { lease: Lease? = none, next: Link? = none }',
  'shared struct Shelf { item: Link? = none }',
  'ista fn putOn(shelf: Shelf, link: Link) -> Int:',
  '  shelf->item = link',
  '  0',
];

/** A relayed callee re-reading a part an unknown call it made rewrote: `relayedRead()`. */
export const relayedRead: CyclicCase = {
  name: 'a relayed callee re-reading a part an unknown call it made rewrote',
  body: ['relayedRead()'],
  extra: [
    ...shelf,
    'ista fn staleRead(f: ista fn() -> Int, shelf: Shelf, y: Link):',
    '  _ = f()',
    '  y->next = shelf->item',
    'ista fn relayRead(f: ista fn() -> Int, shelf: Shelf, y: Link): staleRead(f, shelf, y)',
    'ista fn relayedRead():',
    '  const y = new Link{lease: new Lease{n: 5}}',
    '  const w = new Link{next: y}',
    '  const shelf = new Shelf{}',
    '  relayRead(ista fn(): putOn(shelf, w), shelf, y)',
  ],
};

export const staleFactPrograms: readonly CyclicCase[] = [
  relayedRead,
  {
    name: 'a relayed callee writing what one unknown call gives after another put it there',
    body: ['relayedReach()'],
    extra: [
      ...shelf,
      'ista fn staleReach(f: ista fn() -> Int, g: ista fn() -> Link, h: Link):',
      '  _ = f()',
      '  h->next = g()',
      'ista fn relayReach(f: ista fn() -> Int, g: ista fn() -> Link, h: Link): staleReach(f, g, h)',
      'ista fn relayedReach():',
      '  const h = new Link{lease: new Lease{n: 5}}',
      '  const shelf = new Shelf{}',
      '  relayReach(ista fn(): putOn(shelf, h), ista fn(): shelf->item ?? new Link{}, h)',
    ],
  },
  {
    name: 'a callee writing a place given by `&` that an unknown call it made reassigned',
    body: ['reassignedPlace()'],
    extra: [
      ...shelf,
      'ista fn staleRef(f: ista fn() -> Int, place: &Link, h: Link):',
      '  _ = f()',
      '  h->next = place',
      'ista fn reassignedPlace():',
      '  const h = new Link{lease: new Lease{n: 5}}',
      '  let current = new Link{}',
      '  staleRef(ista fn(): { current = h; 0 }, &current, h)',
    ],
  },
];
