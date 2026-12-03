/**
 * What an unknown call relies on (design.md §5.5): the inputs it isn't given sharing nothing with
 * those it is, a separation the callee's callers are required to see to only where the callee's
 * findings rely on it (separation.ts), reported as one.
 */

import { describe, expect, it } from 'vitest';
import { findingsIn } from '../../lifetimes.test-kit.ts';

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

  it('requires none of a callee relying on nothing an unknown call may change', () => {
    const source = [
      "import Inbox from '/std/inbox'",
      'ista fn two(a: ista fn() -> Int, b: ista fn() -> Int) -> Int: a() + b()',
      'ista fn sent(log: Inbox<String>, n: Int) -> Int:',
      '  log.send("sent")',
      '  n',
      'ista fn subject(log: Inbox<String>) -> Int:',
      '  two(ista fn(): sent(log, 1), ista fn(): sent(log, 2))',
    ].join('\n');
    expect(findingsIn(source)).toEqual([]);
  });

  it("requires none of `try`'s canonical worker, whose work and handler send on one log", () => {
    const source = [
      "import Inbox from '/std/inbox'",
      'ista async fn worker(log: Inbox<String>, jobs: Inbox<Int>):',
      '  await try { while true: log.send("job " + String(await jobs.receive())) } catch fn e: log.send("flushed")',
    ].join('\n');
    expect(findingsIn(source)).toEqual([]);
  });

  it("requires none of a `try`'s handler releasing what its work ships", () => {
    const source = [
      ...shelf,
      'ista async fn ship(link: Link) -> Result<Int, String>: Ok(1)',
      'ista fn release(link: Link): link->next = none',
      'ista async fn subject(item: Link) -> Int:',
      '  await try { await ship(item) } catch fn(e): { release(item); 0 }',
    ].join('\n');
    expect(findingsIn(source)).toEqual([]);
  });

  it("requires none of `try`'s simple rows, whose work and handler write one counter", () => {
    const source = [
      ...shelf,
      'shared struct Counter { lease: Lease, n: Int = 0 }',
      'fn parse(s: String) -> Result<Int, String>: Ok(1)',
      'fn parsed(c: Counter, s: String) -> Int:',
      '  try { c->n = 1; parse(s) } catch fn(e): { c->n = 2; 0 }',
      'fn found(c: Counter, s: Int?) -> Int:',
      '  try { c->n = 1; s } catch { c->n = 2; 0 }',
    ].join('\n');
    expect(findingsIn(source)).toEqual([]);
  });
});
