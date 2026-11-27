/**
 * A `let`'s parts after what writes them (proposal 19, Rule 2): an assignment teaches what it
 * assigns; a callee taking any of it by `&` (an element's write, its container), a loop or a lambda
 * forget what they may change, a receiver passed whole forgetting the value too; and a write
 * through a narrowed part reaches the stored value.
 */

import { describe, expect, it } from 'vitest';
import { codes, gives, operatorTypes } from './narrowing.test-kit.ts';

const box = [
  'struct Box:\n  v: Int?',
  'struct Outer:\n  b: Box',
  'fn id(b: Box?) -> Box?:\n  b',
  'fn clear(self: &Box):\n  self.v = none',
  'fn clr(x: &Int?):\n  x = none',
  'fn clrBox(x: &Box):\n  x.v = none',
  'fn inc(x: &Int):\n  x += 1',
  'fn set(x: &Int?):\n  x = 100',
  'fn op_index(self: Box, key: Int) -> Int: key',
  'fn op_setIndex(self: &Box, key: Int, value: Int):\n  self.v = none',
].join('\n');

describe('an assignment teaches what it assigns', () => {
  it.each([
    ['none', 'let b = Box{v: 5}\nif b.v == none: return "n"\nb.v = none\n`${b.v ?? 9}`', '9'],
    ['a value', 'let b = Box{v: none}\nb.v = 5\n`${b.v + 1}`', '6'],
    [
      'a later value',
      'let b = Box{v: 5}\nif b.v == none: return "n"\nb.v = none\nb.v = 5\n`${b.v + 1}`',
      '6',
    ],
    [
      'a compound assignment',
      'let b = Box{v: 4}\nif b.v == none: return "n"\nb.v += 1\n`${b.v + 1}`',
      '6',
    ],
    [
      'a write through a narrowed root',
      'let x = id(Box{v: 5})\nif x == none: return "n"\nx.v = 5\nif x.v == none: return "m"\n`${x.v + 1}`',
      '6',
    ],
    [
      'let y = b.v, as C# reads it',
      'const b = Box{v: 5}\nif b.v == none: return "n"\nlet y = b.v\nconst z = y + 1\ny = none\n`${z}${y ?? 7}`',
      '67',
    ],
  ])('%s', async (_, body, result) => {
    expect(await gives(body, box)).toBe(result);
  });
});

describe('a part is forgotten after a change that may reach it', () => {
  /** `f` narrowing `b.v` and `o.b.v`, then making `change`, then reading both. */
  const changed = (change: string) =>
    `${box}\nfn f() -> Int:\n  let b = Box{v: 5}\n  let o = Outer{b: b}\n  if b.v == none: return 0\n  if o.b.v == none: return 0\n  ${change}\n  o.b.v + b.v`;

  it.each([
    ['assigning the value whole', 'b = Box{v: none}'],
    ['a parenthesized target', '(b).v = none'],
    ['a doubly parenthesized target', '((b.v)) = none'],
    ['a destructuring target', '(b.v, o.b.v) = (none, none)'],
    ['a method taking it by &', 'b.clear()'],
    ['passing it by &', 'clrBox(&b)'],
    ['a part passed by &', 'clr(&b.v)'],
    ['a part passed by & through parentheses', 'clr(&(b).v)'],
    ['a nested part passed by &', 'clr(&o.b.v)'],
    ['the value holding it passed by &', 'clrBox(&o.b)'],
    ['a method taking the value holding it by &', 'o.b.clear()'],
    ['the root assigned whole', 'o = Outer{b: Box{v: none}}'],
    ['the middle assigned whole', 'o.b = Box{v: none}'],
    ['a local fn assigning it, called', 'fn m():\n    b.v = none\n  m()'],
    ['a loop writing the part', 'for i in 0..2:\n    b.v = none'],
    ['a lambda written before a later write', 'const g = fn() -> Int: b.v + 1\n  b.v = none'],
    ['an element written, its container passed by &', 'b[0] = 9\n  o.b[0] = 3'],
    ['an element written by a compound assignment', 'b[0] += 1\n  o.b[0] += 1'],
    ['an element passed by &', 'inc(&b[0])\n  inc(&o.b[0])'],
  ])('%s', (_, change) => {
    expect(codes(changed(change))).toContain(operatorTypes);
  });

  it('never narrows a part a local fn written before the test assigns', () => {
    const text = `${box}\nfn f() -> Int:\n  let b = Box{v: 5}\n  fn m():\n    b.v = none\n  if b.v == none: return 0\n  b.v + 1`;
    expect(codes(text)).toContain(operatorTypes);
  });

  it('keeps the value narrowed where only its parts may change', async () => {
    const body = 'let b = id(Box{v: 5})\nif b == none: return "n"\nb.clear()\n`${b.v ?? 9}`';
    expect(await gives(body, box)).toBe('9');
  });

  it.each([
    ['its root', 'let b = id(Box{v: 5})\nif b == none: return "n"', 'b'],
    ['a part', 'let o = (id(Box{v: 5}), 1)\nif o.0 == none: return "n"', 'o.0'],
  ])(
    'forgets %s a loop passes whole to a method its declared type alone has',
    async (_, start, receiver) => {
      const declarations = `${box}\nfn reset(self: &Box?):\n  self = none`;
      const read = `\`\${${receiver}?.v ?? 0}\``;
      const loop = `let s = ""\nfor i in 0..2:\n  s = s + ${read}\n  ${receiver}.reset()\ns`;
      expect(await gives(`${start}\n${loop}`, declarations)).toBe('50');
    },
  );

  it('forgets what a loop passes whole however its start reads it, as its declared type names the method', async () => {
    const declarations = [
      'struct A { v: Int }',
      'struct B { w: Int }',
      'fn mk() -> A | B | None: A{v: 1}',
      'fn m(self: &(A | B)):\n  self = B{w: 2}',
      'fn m(self: &(A | B | None)):\n  self = none',
    ].join('\n');
    const body = [
      'let x = mk()',
      'if x == none: return "n"',
      'let s = ""',
      'for i in 0..2:',
      '  s = s + (if x is A: "a" elif x is B: `${x.w}` else: "n")',
      '  if x is A: x.m()',
      's',
    ].join('\n');
    expect(await gives(body, declarations)).toBe('an');
  });
});

describe('a write through a narrowed part reaches the stored value', () => {
  it.each([
    ['by & twice', 'let b = Box{v: 1}\nif b.v != none:\n  inc(&b.v)\n  inc(&b.v)\n`${b.v}`', '3'],
    ['by & as declared', 'let b = Box{v: 1}\nif b.v != none:\n  set(&b.v)\n`${b.v}`', '100'],
    [
      'a nested part, compound, by & and assigned',
      'let o = Outer{b: Box{v: 1}}\nif o.b.v != none:\n  o.b.v += 5\n  inc(&o.b.v)\n  o.b.v = o.b.v + 1\n`${o.b.v}`',
      '8',
    ],
    [
      'tuple items',
      'let t: (Int?, Int?) = (1, 2)\nif t.0 != none and t.1 != none:\n  t.0 += t.1\n  inc(&t.1)\n`${t.0} ${t.1}`',
      '3 3',
    ],
    [
      'each pass of a loop narrowing it',
      'let b = Box{v: 3}\nlet total = 0\nwhile b.v != none:\n  total += b.v\n  if total > 5: b.v = none\n  else: b.v = b.v + 1\n`${total}`',
      '7',
    ],
  ])('%s', async (_, body, result) => {
    expect(await gives(body, box)).toBe(result);
  });
});
