/**
 * What a separation's report says (design.md §5.5): one report per holder type the callee relies on
 * its inputs not sharing, each naming the two parameters relied on apart, and, where both are plain
 * function parameters, the remedy of typing one `sendable` or `inert` (§6.4). Which calls are reported
 * is the conformance tree's
 * (`test/conformance/16-lifetimes-and-disposal/00-lifetimes-and-disposal/invalid-cycles-across-callbacks.ista`).
 */

import { describe, expect, it } from 'vitest';
import { shelf as shelfOfLinks } from '../../../../../../../test/cyclic-programs/stale-facts.ts';
import { cyclesIn } from '../../lifetimes.test-kit.ts';

/** A callee keeping a fact across a callback it reads out of a field, code nobody sees, and its caller. */
const staleField = [
  'shared struct Lease { n: Int }',
  'fn dispose(self: Lease): ()',
  ...shelfOfLinks,
  'shared struct Callback { run: ista fn() -> Int }',
  'ista fn staleField(cb: Callback, shelf: Shelf, y: Link):',
  '  _ = (cb->run)()',
  '  y->next = shelf->item',
  'ista fn relayField(cb: Callback, shelf: Shelf, y: Link): staleField(cb, shelf, y)',
  'ista fn subject():',
  '  const y = new Link{lease: new Lease{n: 5}}',
  '  const w = new Link{next: y}',
  '  const shelf = new Shelf{}',
  '  relayField(new Callback{run: ista fn(): putOn(shelf, w)}, shelf, y)',
].join('\n');

/**
 * A callee writing what one plain function parameter gave after running another, which a relay
 * hands on as one of two closures, which one a test decides, so nothing replays it (one closure
 * calling it, or one read back out of a struct, would be seen through), and a caller handing both
 * one shelf.
 */
const plainFunctionsSharing = [
  'shared struct Lease { n: Int }',
  'fn dispose(self: Lease): ()',
  ...shelfOfLinks,
  'ista fn stale(f: ista fn() -> Int, g: ista fn() -> Shelf, y: Link):',
  '  const shelf = g()',
  '  _ = f()',
  '  y->next = shelf->item',
  'ista fn relay(f: ista fn() -> Int, g: ista fn() -> Shelf, y: Link):',
  '  let run = ista fn(): f()',
  '  if y->next == none: run = ista fn(): f() + 1',
  '  stale(run, g, y)',
  'ista fn subject():',
  '  const y = new Link{lease: new Lease{n: 5}}',
  '  const w = new Link{next: y}',
  '  const shelf = new Shelf{}',
  '  relay(ista fn(): putOn(shelf, w), ista fn(): shelf, y)',
].join('\n');

describe('a separation a callee relies on', () => {
  it('is reported once per holder type, each a cycle path of its own', () => {
    expect(new Set(cyclesIn(staleField).map(({ message }) => message)).size).toBe(2);
  });

  it('suggests typing one of two plain function parameters sendable or inert', () => {
    const found = cyclesIn(plainFunctionsSharing).find(({ code }) => code === 5725);
    expect(found?.message).toContain("Or type 'f' or 'g' 'sendable' or 'inert'");
  });

  it('names the two parameters it relies on apart', () => {
    const [found] = cyclesIn(staleField);
    expect(found?.message).toContain("reaches (its 'cb') to share nothing");
    expect(found?.message).toContain("given here (its 'shelf')");
  });
});
