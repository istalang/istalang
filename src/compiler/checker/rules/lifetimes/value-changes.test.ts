/**
 * A replacement affects both reach and what a value is known to do. Reference calls may change
 * the callable or future in a local. An exact store of none empties a cell held by a closure.
 */

import { describe, expect, it } from 'vitest';
import { findingsIn } from './lifetimes.test-kit.ts';

describe('replacement of tracked values', () => {
  it('finds a holder returned by a callable written through a reference', () => {
    const source = [
      'type H = Holder<"simple">',
      'fn replace(x: &fn() -> H, y: fn() -> H): x = y',
      'fn run():',
      '  const keep = holder<"simple">()',
      '  const child = holder<"simple">()',
      '  let choose: fn() -> H = fn(): child',
      '  replace(&choose, fn(): keep)',
      '  keep(choose)',
    ].join('\n');
    expect(findingsIn(source)).toEqual(['8:call']);
  });

  it.each([
    ['known', 'fn(x: &fn() -> H): { x = fn(): keep }', '7:separation'],
    [
      'selected',
      'if flag: fn(x: &fn() -> H): { x = fn(): keep } else: fn(x: &fn() -> H): ()',
      '7:call',
    ],
  ])(
    'forgets a callback replaced through a reference by a %s function value',
    (_kind, change, found) => {
      const source = [
        'type H = Holder<"simple">',
        'fn run(flag: Bool):',
        '  const keep = holder<"simple">()',
        '  let choose: fn() -> H = fn(): holder<"simple">()',
        `  const change = ${change}`,
        '  change(&choose)',
        '  keep(choose)',
      ].join('\n');
      expect(findingsIn(source)).toContain(found);
    },
  );

  it('uses the future written through a reference when the local is awaited', () => {
    const source = [
      'shared struct Node { next: Node? = none }',
      'fn dispose(self: Node): ()',
      'ista async fn later(value: Node) -> Node: value',
      'ista fn replace(x: &Future<Node, "ista">, y: Future<Node, "ista">): x = y',
      'ista async fn run():',
      '  const target = new Node{}',
      '  const child = new Node{}',
      '  let chosen = later(child)',
      '  replace(&chosen, later(target))',
      '  const got = await chosen',
      '  target->next = got',
    ].join('\n');
    expect(findingsIn(source)).toEqual(['11:write']);
  });

  it.each([
    ['observes', 'const observed = x', []],
    ['replaces', 'x = ista fn(): root', ['14:call']],
  ])(
    'keeps a read-only origin and forgets it when the helper %s a reference',
    (_kind, body, expected) => {
      const source = [
        'shared struct Node { next: Node? = none }',
        'fn dispose(self: Node): ()',
        'ista const root = new Node{}',
        `ista fn useRef(x: &ista fn() -> Node): ${body}`,
        'ista fn store(n: Node, make: ista fn() -> Node):',
        '  const v = make()',
        '  n->next = v',
        'ista fn run():',
        '  const child = new Node{}',
        '  root->next = child',
        '  const dest = root',
        '  let choose: ista fn() -> Node = ista fn(): { const kept = dest; child }',
        '  useRef(&choose)',
        '  store(dest, choose)',
      ].join('\n');
      expect(findingsIn(source)).toEqual(expected);
    },
  );

  it('observes none in a captured optional until the holder is assigned again', () => {
    const source = [
      'type H = Holder<"simple">',
      'fn run():',
      '  const keep = holder<"simple">()',
      '  let selected: H? = keep',
      '  const choose = fn(): selected',
      '  selected = none',
      '  keep(choose)',
      '  selected = keep',
      '  keep(choose)',
    ].join('\n');
    expect(findingsIn(source)).toEqual(['9:call']);
  });

  it('accepts a self-referential closure with an integer counter in another captured cell', () => {
    const source = [
      'fn counted() -> Int:',
      '  let left = 3',
      '  let f: fn() -> Int = fn(): 0',
      '  f = fn(): if left == 0: 0 else: { left -= 1; 1 + f() }',
      '  f()',
    ].join('\n');
    expect(findingsIn(source)).toEqual([]);
  });
});
