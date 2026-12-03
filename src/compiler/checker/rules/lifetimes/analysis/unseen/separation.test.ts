/**
 * What an unknown call relies on (design.md §5.5): the inputs it isn't given sharing nothing with
 * those it is, a separation the callee's callers are required to see to only where the callee's
 * findings rely on it (separation.ts), reported as one.
 */

import { describe, expect, it } from 'vitest';
import {
  relayedRead,
  shelf as shelfOfLinks,
} from '../../../../../../../test/cyclic-programs/stale-facts.ts';
import { findingsIn } from '../../lifetimes.test-kit.ts';

/** A disposable, which the links of the stale-fact programs may hold. */
const lease = ['shared struct Lease { n: Int }', 'fn dispose(self: Lease): ()'];
const shelf = [...lease, ...shelfOfLinks];

describe('separation', () => {
  it('reports the separations a relayed callee relies on, apart from its writes', () => {
    const source = [...lease, ...(relayedRead.extra ?? [])].join('\n');
    const kinds = findingsIn(source).map((finding) => finding.split(':')[1]);
    expect(kinds).toEqual(['separation', 'separation']);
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
  /** Callees keeping a fact across an unknown call, each through a relay, and the call making it stale. */
  const stale: readonly (readonly [string, readonly string[], string])[] = [
    [
      'a part re-read after the call, into a third input',
      [
        'ista fn sA(f: ista fn() -> Int, shelf: Shelf, out: Link):',
        '  _ = f()',
        '  out->next = shelf->item',
        'ista fn rA(f: ista fn() -> Int, shelf: Shelf, out: Link): sA(f, shelf, out)',
      ],
      'rA(ista fn(): putOn(shelf, w), shelf, y)',
    ],
    [
      'a part read again by a later call of another callback',
      [
        'ista fn sB(f: ista fn() -> Int, g: ista fn() -> Int, shelf: Shelf, y: Link):',
        '  _ = f()',
        '  _ = g()',
        '  y->next = shelf->item',
        'ista fn rB(f: ista fn() -> Int, g: ista fn() -> Int, shelf: Shelf, y: Link): sB(f, g, shelf, y)',
      ],
      'rB(ista fn(): putOn(shelf, w), ista fn(): 1, shelf, y)',
    ],
    [
      'a part read into a local after the call',
      [
        'ista fn sD(f: ista fn() -> Int, shelf: Shelf, y: Link):',
        '  const before = shelf->item',
        '  _ = f()',
        '  const after = shelf->item',
        '  y->next = after',
        'ista fn rD(f: ista fn() -> Int, shelf: Shelf, y: Link): sD(f, shelf, y)',
      ],
      'rD(ista fn(): putOn(shelf, w), shelf, y)',
    ],
    [
      'a part handed to another function after the call',
      [
        'ista fn link(y: Link, z: Link?): y->next = z',
        'ista fn sE(f: ista fn() -> Int, shelf: Shelf, y: Link):',
        '  _ = f()',
        '  link(y, shelf->item)',
        'ista fn rE(f: ista fn() -> Int, shelf: Shelf, y: Link): sE(f, shelf, y)',
      ],
      'rE(ista fn(): putOn(shelf, w), shelf, y)',
    ],
    [
      'a generic callback',
      [
        'ista fn sK<T>(f: ista fn() -> T, shelf: Shelf, y: Link):',
        '  _ = f()',
        '  y->next = shelf->item',
        'ista fn rK<T>(f: ista fn() -> T, shelf: Shelf, y: Link): sK(f, shelf, y)',
      ],
      'rK(ista fn(): putOn(shelf, w), shelf, y)',
    ],
    [
      'a callback held in a field',
      [
        'shared struct Callback { run: ista fn() -> Int }',
        'ista fn sL(cb: Callback, shelf: Shelf, y: Link):',
        '  _ = (cb->run)()',
        '  y->next = shelf->item',
        'ista fn rL(cb: Callback, shelf: Shelf, y: Link): sL(cb, shelf, y)',
      ],
      'rL(new Callback{run: ista fn(): putOn(shelf, w)}, shelf, y)',
    ],
  ];

  it.each(stale)('reports a separation the callee relies on across %s', (_name, callee, call) => {
    const source = [
      ...shelf,
      ...callee,
      'ista fn subject():',
      '  const y = new Link{lease: new Lease{n: 5}}',
      '  const w = new Link{next: y}',
      '  const shelf = new Shelf{}',
      `  ${call}`,
    ].join('\n');
    const line = source.split('\n').length;
    expect(findingsIn(source)).toContain(`${line}:separation`);
  });

  it("keeps a recursive callee's separations whatever its findings", () => {
    const source = [
      "import Inbox from '/std/inbox'",
      'ista fn sent(log: Inbox<String>) -> Int:',
      '  log.send("sent")',
      '  1',
      'ista fn twice(a: ista fn() -> Int, b: ista fn() -> Int, n: Int) -> Int:',
      '  if n > 0: twice(a, b, n - 1) else: a() + b()',
      'ista fn subject(log: Inbox<String>) -> Int:',
      '  twice(ista fn(): sent(log), ista fn(): sent(log), 2)',
    ].join('\n');
    expect(findingsIn(source)).toEqual(['8:separation']);
  });
});
