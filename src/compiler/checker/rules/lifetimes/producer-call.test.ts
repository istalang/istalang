/**
 * A callee storing what a function it was passed gives (a producer): the caller runs that function
 * where it passes it (calls/callbacks/substituted-invocations.ts), so its result reaches the
 * destination through an argument, capture or weak reference as the caller's state says, past every
 * write the callee makes. Two results that share a child can still be stored together across loop
 * iterations.
 */

import { describe, expect, it } from 'vitest';
import { findingsIn } from './lifetimes.test-kit.ts';

const install = [
  'shared struct Node { next: Node? = none }',
  'fn dispose(self: Node): ()',
  'fn install(target: Node, make: fn() -> Node?):',
  '  const result = make()',
  '  target->next = result',
];

describe('a call that stores what its producer gives', () => {
  it('accepts receipts and pending futures kept across loop iterations', () => {
    const source = [
      "import Inbox from '/std/inbox'",
      'ista async fn job(box: Inbox<Int>): _ = await box.receive()',
      'ista fn run(box: Inbox<Int>):',
      '  const keep = holder()',
      '  for _ in 0..2:',
      '    keep box.sendRevertible(1)',
      '    keep job(box)',
    ].join('\n');
    expect(findingsIn(source)).toEqual([]);
  });

  it('checks an obligation lifted through the producer at each caller', () => {
    const source = [
      ...install,
      'fn usingChild(target: Node, child: Node): install(target, fn(): child)',
      'ista fn run():',
      '  const target = new Node{}',
      '  const child = new Node{}',
      '  for _ in 0..2: usingChild(target, child)',
      '  usingChild(target, target)',
    ].join('\n');
    expect(findingsIn(source)).toEqual(['11:call']);
  });

  it.each([
    ['an inert capture', 'weak.deref()'],
    ['a shared child', '{ const kept = child; weak.deref() }'],
  ])('finds a destination returned through a weak reference with %s', (_case, body) => {
    const source = [
      ...install,
      'ista fn run():',
      '  const target = new Node{}',
      '  const child = new Node{}',
      '  target->next = child',
      '  const weak = WeakRef(target)',
      `  install(target, fn(): ${body})`,
    ].join('\n');
    expect(findingsIn(source)).toEqual(['11:call']);
  });

  it('retains evaluated arguments when the producer reassigns a captured variable', () => {
    const source = [
      ...install,
      'fn run():',
      '  let target = new Node{}',
      '  const saved = target',
      '  const child = new Node{}',
      '  install(target, fn(): { target = child; saved })',
    ].join('\n');
    expect(findingsIn(source)).toEqual(['10:call']);
  });
});

describe('a producer run past the writes around it', () => {
  it.each([
    ['before', ['  _ = 1'], []],
    ['after', [], ['  _ = 1']],
    ['after an inert helper', ['  discard()'], []],
    ['across an unconditional join', ['  if flag: _ = 1 else: _ = 2'], []],
  ] as const)('keeps a repeated independent result with inert work %s', (_where, before, after) => {
    const source = [
      ...install.slice(0, 2),
      'fn discard(): ()',
      'fn install(target: Node, make: fn() -> Node?, flag: Bool):',
      ...before,
      '  const value = make()',
      ...after,
      '  target->next = value',
      'ista fn run():',
      '  const target = new Node{}',
      '  const child = new Node{}',
      '  for _ in 0..2: install(target, fn(): child, false)',
    ].join('\n');
    expect(findingsIn(source)).toEqual([]);
  });
  it('follows a callable parameter copied to a local before the invocation', () => {
    const source = [
      ...install.slice(0, 2),
      'fn save(target: Node, make: fn() -> Node?):',
      '  const choose = make',
      '  target->next = choose()',
      'fn use():',
      '  const target = new Node{}',
      '  const child = new Node{}',
      '  for _ in 0..2: save(target, fn(): child)',
      '  save(target, fn(): target)',
    ].join('\n');
    expect(findingsIn(source)).toEqual(['10:call']);
  });

  it('checks a mutable read at its position before a producer changes the cell', () => {
    const source = [
      ...install.slice(0, 2),
      'fn save(target: Node, cell: Shared<Node>, make: fn() -> Node):',
      '  const saved = cell->value',
      '  const produced = make()',
      '  target->next = saved',
      'fn use():',
      '  const target = new Node{}',
      '  const child = new Node{}',
      '  const cell = new Shared{value: target}',
      '  save(target, cell, fn(): { cell->value = child; child })',
    ].join('\n');
    expect(findingsIn(source)).toContain('11:call');
  });

  it('checks at the call a write the callee makes before running the producer it passes', () => {
    const source = [
      ...install.slice(0, 2),
      'fn save(target: Node, cell: Shared<Node>, make: fn() -> Node):',
      '  cell->value = target',
      '  const produced = make()',
      '  target->next = produced',
      'fn use():',
      '  const target = new Node{}',
      '  const cell = new Shared{value: new Node{}}',
      '  save(target, cell, fn(): cell->value)',
    ].join('\n');
    expect(findingsIn(source)).toEqual(['10:call']);
  });

  it('preserves the dependency of an omitted default on an earlier argument', () => {
    const source = [
      ...install.slice(0, 2),
      'fn save(target: Node, make: fn() -> Node, fallback: Node = target):',
      '  const produced = make()',
      '  target->next = fallback',
      'fn use():',
      '  const target = new Node{}',
      '  save(target, fn(): new Node{})',
    ].join('\n');
    expect(findingsIn(source)).toEqual(['8:call']);
  });

  it('checks the original conservative obligation on a callback forwarded through a parameter', () => {
    const source = [
      ...install,
      'fn relay(target: Node, cb: fn() -> Node?): install(target, cb)',
      'fn use():',
      '  const target = new Node{}',
      '  relay(target, fn(): target)',
    ].join('\n');
    expect(findingsIn(source)).toEqual(['9:call']);
  });

  it('finds the cycle through a producer adapted to return a ready future', () => {
    const source = [
      'shared struct Box { pending: Future<Box, Ista>? = none }',
      'ista fn install(box: Box, make: ista fn() -> Future<Box, Ista>):',
      '  const request = make()',
      '  box->pending = request',
      'ista fn use():',
      '  const box = new Box{}',
      '  const get = fn(): box',
      '  install(box, get)',
    ].join('\n');
    expect(findingsIn(source)).toEqual(['8:call']);
  });
});
