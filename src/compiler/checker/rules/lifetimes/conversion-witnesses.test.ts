/**
 * A witness a part-by-part conversion puts into an `any` (§8.1, §16): wherever the part sits (an
 * array's items, a map's values, a tuple's element, a struct's or an enum's field, an anonymous
 * struct's field), a witness that closes a cycle through a disposable is found, as it is for the
 * value put in directly. Generic conversions whose witnesses only an instantiation names are
 * witnesses.test.ts's.
 */

import { describe, expect, it } from 'vitest';
import { findingsIn } from './lifetimes.test-kit.ts';

const bad = [
  'shared struct Lease:',
  '  n: Int',
  'fn dispose(self: Lease): ()',
  'shared struct Node:',
  '  lease: Lease',
  '  next: Node? = none',
  'trait Bad:',
  '  fn tie(self: Self, other: Node)',
  'fn tie(self: Node, other: Node):',
  '  self->next = other',
  'struct Plain { n: Int }',
  'fn tie(self: Plain, other: Node): ()',
  'struct Box<T> { v: T }',
  'enum Choice<T>:',
  '  Some(v: T)',
  '  Nothing',
];

describe('the witness a conversion of parts puts into an `any`', () => {
  const concrete = [
    {
      part: 'an array item',
      from: 'Array<Node>',
      to: 'Array<any(Bad)>',
      build: '[n]',
      read: 'xs[0]',
    },
    {
      part: 'a map value',
      from: 'Map<String, Node>',
      to: 'Map<String, any(Bad)>',
      build: '["k": n]',
      read: 'xs["k"]',
    },
    {
      part: 'a tuple element',
      from: '(Node, Int)',
      to: '(any(Bad), Int)',
      build: '(n, 1)',
      read: 'xs.0',
    },
    {
      part: 'a struct field',
      from: 'Box<Node>',
      to: 'Box<any(Bad)>',
      build: 'Box{v: n}',
      read: 'xs.v',
    },
    {
      part: 'an anonymous struct field',
      from: 'Box<Node>',
      to: '{v: any(Bad)}',
      build: 'Box{v: n}',
      read: 'xs.v',
    },
    {
      part: 'an enum payload',
      from: 'Choice<Node>',
      to: 'Choice<any(Bad)>',
      build: 'Choice.Some(v: n)',
      read: 'unwrapped(xs)',
    },
    {
      part: 'an array inside a tuple',
      from: '(Array<Node>, Int)',
      to: '(Array<any(Bad)>, Int)',
      build: '([n], 1)',
      read: 'xs.0[0]',
    },
  ];

  it.each(concrete)('is found through $part', ({ from, to, build, read }) => {
    const unwrapped = [
      'fn unwrapped(c: Choice<any(Bad)>) -> any(Bad):',
      '  match c:',
      '    case Some(v): v',
      '    case Nothing: panic("none")',
    ].join('\n');
    const source = [
      ...bad,
      unwrapped,
      'ista fn subject():',
      '  const n = new Node{lease: new Lease{n: 1}}',
      `  const raw: ${from} = ${build}`,
      `  const xs: ${to} = raw`,
      `  ${read}.tie(n)`,
    ].join('\n');
    expect(findingsIn(source).length).toBeGreaterThan(0);
  });

  it('finds nothing where the converted parts are harmless', () => {
    const source = [
      ...bad,
      'ista fn subject():',
      '  const n = new Node{lease: new Lease{n: 1}}',
      '  const raw: Array<Plain> = [Plain{n: 1}]',
      '  const xs: Array<any(Bad)> = raw',
      '  xs[0].tie(n)',
    ].join('\n');
    expect(findingsIn(source)).toEqual([]);
  });
});
