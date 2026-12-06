/**
 * A write behind a part of an input that no input path names (a recursive group names its inputs
 * whole, a call reads a part out): its value may share nothing with the input, so a node written
 * behind the cell already holding it is found, through a relay too (design.md §5.7).
 */

import { describe, expect, it } from 'vitest';
import { findingsIn } from './lifetimes.test-kit.ts';

const declarations = [
  'shared struct Lease:',
  '  n: Int',
  'fn dispose(self: Lease): ()',
  'shared struct Node:',
  '  lease: Lease',
  '  next: Node? = none',
  'fn valueOf(s: Shared<Node?>) -> Node?: s->value',
  'fn linkRec(s: Shared<Node?>, x: Node, first: Bool) -> ():',
  '  if first:',
  '    s->value = x',
  '    linkRec(s, x, false)',
  '  elif s->value is Node as p:',
  '    p->next = x',
  'fn linkLater(s: Shared<Node?>, x: Node, first: Bool) -> ():',
  '  if first:',
  '    linkLater(s, x, false)',
  '  elif s->value is Node as p:',
  '    p->next = x',
  'fn linkRead(s: Shared<Node?>, x: Node):',
  '  if valueOf(s) is Node as p:',
  '    p->next = x',
  'fn relayRead(s: Shared<Node?>, x: Node): linkRead(s, x)',
  'fn relayLater(s: Shared<Node?>, x: Node): linkLater(s, x, true)',
];

/** Where `linkRec` calls itself, whatever it is given writing `x` behind `s`, then into itself. */
const ownCall = `${declarations.indexOf('    linkRec(s, x, false)') + 1}:call`;

describe('a write behind a part no input names', () => {
  it('finds a cycle a recursive group closes behind a part of its input', () => {
    expect(findingsIn(declarations.join('\n'))).toEqual([ownCall]);
  });

  it.each([
    ['a recursive group', 'linkLater(s, a, true)'],
    ['a part read through a call', 'linkRead(s, a)'],
    ['a relay of a recursive group', 'relayLater(s, a)'],
    ['a relay of a part read through a call', 'relayRead(s, a)'],
  ])('finds a node written behind the cell holding it, through %s', (_through, call) => {
    const source = [
      ...declarations,
      'ista fn subject():',
      '  const s = new Shared<Node?>{value: none}',
      '  const a = new Node{lease: new Lease{n: 0}}',
      '  s->value = a',
      `  ${call}`,
    ];
    expect(findingsIn(source.join('\n'))).toEqual([ownCall, `${source.length}:call`]);
  });

  it.each([
    [
      'a fresh node written behind the cell',
      '    p->next = new Node{lease: new Lease{n: 1}}',
      'linkRec(s, a, true)',
    ],
    ['an input sharing nothing with the cell', '    p->next = x', 'linkRec(s, b, true)'],
  ])('accepts %s', (_what, write, call) => {
    const source = [
      ...declarations.slice(0, 6),
      'fn linkRec(s: Shared<Node?>, x: Node, first: Bool) -> ():',
      '  if first:',
      '    linkRec(s, x, false)',
      '  elif s->value is Node as p:',
      write,
      'ista fn subject():',
      '  const s = new Shared<Node?>{value: none}',
      '  const a = new Node{lease: new Lease{n: 0}}',
      '  const b = new Node{lease: new Lease{n: 2}}',
      '  s->value = a',
      `  ${call}`,
    ];
    expect(findingsIn(source.join('\n'))).toEqual([]);
  });
});
