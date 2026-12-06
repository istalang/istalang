/**
 * A union holding several `any` members that may each hold one type (§8.3, §11.3): a test of the
 * type looks in every one of them, a read takes it out of the one the union's variant names, and a
 * narrowed variable changes it there, a part passed by `&` too, beside other members, in a tuple's
 * part, under `is not` and beside a type parameter member; a type no member can hold is ruled out.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { codesOf, joinedCalls, runMain } from '../written-types.test-kit.ts';

const { heldNoValue, decidedCondition } = checkerDiagnostics;

const traits = [
  'trait Show { fn show(self: Self) -> String }',
  'trait Debug { fn debug(self: Self) -> String }',
  'struct Counter { n: Int }',
  'struct OnlyShow { n: Int }',
  'struct Plain { n: Int }',
  'fn show(self: Counter) -> String: "s"',
  'fn debug(self: Counter) -> String: "d"',
  'fn show(self: OnlyShow) -> String: "s"',
];

describe('a union of several `any` members holding one type (B122)', () => {
  const readAndChange = [
    ...traits,
    'fn bump(self: &Counter): self.n += 10',
    'fn run(given: any(Show) | any(Debug) | Int) -> String:',
    '  let v = given',
    '  if v is Counter:',
    '    v.n += 1',
    '    v.bump()',
    '  match v:',
    '    case Counter as c: `C${c.n}`',
    '    case Int as i: `I${i}`',
    '    case OnlyShow as o: `S${o.n}`',
    '    case _: "other"',
  ];

  it('matches, reads and changes it through either member, beside other members', async () => {
    expect(codesOf(...readAndChange)).toEqual([]);
    const calls = [
      'run(Counter{n: 1} as any(Show))',
      'run(Counter{n: 2} as any(Debug))',
      'run(OnlyShow{n: 3} as any(Show))',
      'run(4)',
    ];
    expect(await runMain('String', joinedCalls(calls), readAndChange)).toBe('C12|C13|S3|I4');
  });

  it('passes a part of it by `&`, its field written back into whichever member holds it', async () => {
    const declarations = [
      ...traits,
      'fn add(x: &Int): x += 100',
      'fn run(given: any(Show) | any(Debug)) -> String:',
      '  let v = given',
      '  if v is Counter:',
      '    add(&v.n)',
      '  match v:',
      '    case Counter as c: `C${c.n}`',
      '    case _: "other"',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = ['run(Counter{n: 1} as any(Show))', 'run(Counter{n: 2} as any(Debug))'];
    expect(await runMain('String', joinedCalls(calls), declarations)).toBe('C101|C102');
  });

  it('tests it in a tuple part and through `is not`', async () => {
    const declarations = [
      ...traits,
      'fn pair(p: (any(Show) | any(Debug), Int)) -> String:',
      '  match p:',
      '    case (Counter as c, k): `${c.n}+${k}`',
      '    case _: "x"',
      'fn isNot(v: any(Show) | any(Debug)) -> String:',
      '  if v is not Counter: return "not"',
      '  `yes${v.n}`',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = [
      'pair((Counter{n: 5} as any(Debug), 6))',
      'pair((OnlyShow{n: 5} as any(Show), 6))',
      'isNot(Counter{n: 7} as any(Debug))',
      'isNot(OnlyShow{n: 8} as any(Show))',
    ];
    expect(await runMain('String', joinedCalls(calls), declarations)).toBe('5+6|x|yes7|not');
  });

  it('tests it beside a type parameter member', async () => {
    const declarations = [
      ...traits,
      'fn generic<T>(v: any(Show) | any(Debug) | T) -> String:',
      '  match v:',
      '    case Counter as c: `C${c.n}`',
      '    case _: "o"',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = [
      'generic<Int>(Counter{n: 9} as any(Show))',
      'generic<Int>(Counter{n: 10} as any(Debug))',
      'generic<String>("s")',
    ];
    expect(await runMain('String', joinedCalls(calls), declarations)).toBe('C9|C10|o');
  });

  it('rules out a type no member can hold, and decides a test of it', () => {
    const declarations = [
      ...traits,
      'fn both(v: any(Show) & any(Debug)) -> String:',
      '  match v:',
      '    case Counter: "c"',
      '    case OnlyShow: "os"',
      '    case Plain: "p"',
      '    case _: "o"',
      'fn either(v: any(Show) | any(Debug)) -> Bool: v is Plain',
    ];
    expect(codesOf(...declarations)).toEqual([
      heldNoValue.code,
      heldNoValue.code,
      decidedCondition.code,
    ]);
  });
});
