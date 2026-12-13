/**
 * What an unknown call relies on (design.md §5.5): the inputs it isn't given sharing nothing with
 * those it is, a separation the callee's callers are required to see to only where the callee's
 * findings rely on it (separation.ts), reported as one. A callback the callee was given relies on
 * none: its caller runs the one it passed (calls/callbacks/substituted-invocations.ts), and finds
 * there what it closes.
 */

import { describe, expect, it } from 'vitest';
import {
  relayedRead,
  shelf as shelfOfLinks,
} from '../../../../../../../test/cyclic-programs/stale-facts.ts';
import { cyclesIn, findingsIn } from '../../lifetimes.test-kit.ts';

/** A disposable, which the links of the stale-fact programs may hold. */
const lease = ['shared struct Lease { n: Int }', 'fn dispose(self: Lease): ()'];
const shelf = [...lease, ...shelfOfLinks];

describe('separation', () => {
  it('finds the cycle a relayed callee closes after its callback at the call passing that callback', () => {
    const source = [...lease, ...(relayedRead.extra ?? [])].join('\n');
    const kinds = findingsIn(source).map((finding) => finding.split(':')[1]);
    expect(kinds).toEqual(['call']);
  });

  it('accepts a callback giving a value that is no part of the input the callee writes it into', () => {
    const source = [
      ...lease,
      'shared struct Node { lease: Lease, next: Node? = none }',
      'fn install(target: Node, make: fn() -> Node?):',
      '  const old = target->next',
      '  const made = make()',
      '  target->next = made',
      'ista fn subject():',
      '  const target = new Node{lease: new Lease{n: 0}}',
      '  const child = new Node{lease: new Lease{n: 1}}',
      '  for _ in 0..2:',
      '    install(target, fn(): child)',
    ].join('\n');
    expect(findingsIn(source)).toEqual([]);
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
      'a part read again by a later call of another callback',
      [
        'ista fn staleAfterTwo(f: ista fn() -> Int, g: ista fn() -> Int, shelf: Shelf, y: Link):',
        '  _ = f()',
        '  _ = g()',
        '  y->next = shelf->item',
        'ista fn relayAfterTwo(f: ista fn() -> Int, g: ista fn() -> Int, shelf: Shelf, y: Link): staleAfterTwo(f, g, shelf, y)',
      ],
      'relayAfterTwo(ista fn(): putOn(shelf, w), ista fn(): 1, shelf, y)',
    ],
    [
      'a part read into a local after the call',
      [
        'ista fn staleLocal(f: ista fn() -> Int, shelf: Shelf, y: Link):',
        '  const before = shelf->item',
        '  _ = f()',
        '  const after = shelf->item',
        '  y->next = after',
        'ista fn relayLocal(f: ista fn() -> Int, shelf: Shelf, y: Link): staleLocal(f, shelf, y)',
      ],
      'relayLocal(ista fn(): putOn(shelf, w), shelf, y)',
    ],
    [
      'a part handed to another function after the call',
      [
        'ista fn link(y: Link, z: Link?): y->next = z',
        'ista fn staleHanded(f: ista fn() -> Int, shelf: Shelf, y: Link):',
        '  _ = f()',
        '  link(y, shelf->item)',
        'ista fn relayHanded(f: ista fn() -> Int, shelf: Shelf, y: Link): staleHanded(f, shelf, y)',
      ],
      'relayHanded(ista fn(): putOn(shelf, w), shelf, y)',
    ],
    [
      'a generic callback',
      [
        'ista fn staleGeneric<T>(f: ista fn() -> T, shelf: Shelf, y: Link):',
        '  _ = f()',
        '  y->next = shelf->item',
        'ista fn relayGeneric<T>(f: ista fn() -> T, shelf: Shelf, y: Link): staleGeneric(f, shelf, y)',
      ],
      'relayGeneric(ista fn(): putOn(shelf, w), shelf, y)',
    ],
  ];

  /** A program calling `callee` as `call`, its last line. */
  const staleProgram = (callee: readonly string[], call: string) =>
    [
      ...shelf,
      ...callee,
      'ista fn subject():',
      '  const y = new Link{lease: new Lease{n: 5}}',
      '  const w = new Link{next: y}',
      '  const shelf = new Shelf{}',
      `  ${call}`,
    ].join('\n');

  it.each(stale)(
    'finds where a callback is passed the cycle a callee closes across %s',
    (_name, callee, call) => {
      const source = staleProgram(callee, call);
      expect(findingsIn(source)).toEqual([`${source.split('\n').length}:call`]);
    },
  );

  /** A callee keeping a fact across a callback it reads out of a field, code nobody sees. */
  const staleField = [
    'shared struct Callback { run: ista fn() -> Int }',
    'ista fn staleField(cb: Callback, shelf: Shelf, y: Link):',
    '  _ = (cb->run)()',
    '  y->next = shelf->item',
    'ista fn relayField(cb: Callback, shelf: Shelf, y: Link): staleField(cb, shelf, y)',
  ];
  const fieldCall = 'relayField(new Callback{run: ista fn(): putOn(shelf, w)}, shelf, y)';

  it('reports the separations a callee relies on across a callback held in a field, one per holder type', () => {
    const source = staleProgram(staleField, fieldCall);
    const line = source.split('\n').length;
    expect(findingsIn(source)).toEqual([`${line}:separation`, `${line}:separation`]);
    // One per holder type, the shelf's and the link's: each a cycle path of its own.
    expect(new Set(cyclesIn(source).map(({ message }) => message)).size).toBe(2);
  });

  it('names the two parameters a separation relies on apart', () => {
    const [found] = cyclesIn(staleProgram(staleField, fieldCall));
    expect(found?.message).toContain("reaches (its 'cb') to share nothing");
    expect(found?.message).toContain("given here (its 'shelf')");
  });

  it('finds where callbacks are passed a write and a cycle of another holder type the callee closes', () => {
    const source = [
      ...shelf,
      'ista fn itemOf(shelf: Shelf) -> Link: shelf->item ?? new Link{}',
      'ista fn handOver(f: ista fn() -> Int, g: ista fn() -> Link, h: Link):',
      '  _ = f()',
      '  h->next = g()',
      'ista fn relayHandOver(f: ista fn() -> Int, g: ista fn() -> Link, h: Link): handOver(f, g, h)',
      'ista fn subject():',
      '  const h = new Link{lease: new Lease{n: 5}}',
      '  const shelf = new Shelf{}',
      '  handOver(ista fn(): putOn(shelf, h), ista fn(): itemOf(shelf), h)',
      '  relayHandOver(ista fn(): putOn(shelf, h), ista fn(): itemOf(shelf), h)',
    ];
    const line = source.length;
    expect(findingsIn(source.join('\n'))).toEqual([`${line - 1}:call`, `${line}:call`]);
  });

  /** A recursive callee running two callbacks, both sending on one log. */
  const twice = [
    "import Inbox from '/std/inbox'",
    'ista fn sent(log: Inbox<String>) -> Int:',
    '  log.send("sent")',
    '  1',
    'ista fn twice(a: ista fn() -> Int, b: ista fn() -> Int, n: Int) -> Int:',
    '  if n > 0: twice(a, b, n - 1) else: a() + b()',
    'ista fn subject(log: Inbox<String>) -> Int:',
    '  twice(ista fn(): sent(log), ista fn(): sent(log), 2)',
  ].join('\n');

  it('accepts a recursive callee running two callbacks its caller passes, both sending on one log', () => {
    expect(findingsIn(twice)).toEqual([]);
  });
});
