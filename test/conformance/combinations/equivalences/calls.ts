/**
 * Every way the spec lets one call be written (§6.2, §6.3, §5.2 getters, §10.2), where two of them
 * once got different verdicts or results (research/bug-history.md, P4: a getter or an operator
 * against its call, a method read against its call, a literal receiver against a plain call, a
 * tuple against a scalar in overload choice, items against branches producing one value, a local
 * `fn` against a lambda, `_ = e` against `const x = e`).
 */

import type { CheckedEquivalence, RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // §5.2: a getter read `x.g` is the call `g(x)`, made on every read, as an argument too (B88).
    name: 'getterReads',
    type: 'String',
    outcome: '"true,true,3"',
    declarations: [
      'struct Bin { items: Array<Int> }',
      'fn get empty(self: Bin) -> Bool: self.items.length() == 0',
      'fn get size(self: Bin) -> Int: self.items.length()',
      'fn id<T>(x: T) -> T: x',
    ],
    members: {
      getter:
        '`${Bin{items: []}.empty},${id(Bin{items: []}.empty)},${id(Bin{items: [1, 2, 3]}.size)}`',
      call: '`${empty(Bin{items: []})},${id(empty(Bin{items: []}))},${id(size(Bin{items: [1, 2, 3]}))}`',
    },
  },
  {
    // §6.2: a method on a literal receiver is the plain call with the literal first (B182).
    name: 'literalReceivers',
    type: 'String',
    outcome: '"3,4,true,2.5"',
    declarations: [
      'fn halved(self: Float) -> Float: self / 2.0',
      'fn charsOf(self: String) -> Int: self.length()',
    ],
    members: {
      method: '`${"abc".charsOf()},${[1, 2, 3, 4].length()},${(1, "a").0 == 1},${5.0.halved()}`',
      function: '`${charsOf("abc")},${length([1, 2, 3, 4])},${(1, "a").0 == 1},${halved(5.0)}`',
    },
  },
  {
    // §6.3: overload choice by the argument's type, however the argument is written (B187).
    name: 'overloadByArgument',
    type: 'String',
    outcome: '"pair,one,pair"',
    declarations: [
      'fn shape(x: (Int, Int)) -> String: "pair"',
      'fn shape(x: Int) -> String: "one"',
      'fn twoOf(a: Int, b: Int) -> (Int, Int): (a, b)',
    ],
    members: {
      literals: '`${shape((1, 2))},${shape(1)},${shape((3, 4))}`',
      bound:
        '{ const p = (1, 2); const n = 1; const q: (Int, Int) = (3, 4); `${shape(p)},${shape(n)},${shape(q)}` }',
      returned: '`${shape(twoOf(1, 2))},${shape(twoOf(1, 2).0)},${shape(twoOf(3, 4))}`',
    },
  },
  {
    // §6.3, §3.3: the overload a literal chooses alone is the one it chooses inside a collection or
    // a branch producing the call's argument (B236).
    name: 'overloadThroughProducers',
    type: 'String',
    outcome: '"int,float,int"',
    declarations: [
      'fn kind(x: Int) -> String: "int"',
      'fn kind(x: Float) -> String: "float"',
      'fn kinds(xs: Array<Int>) -> String: "int"',
      'fn kinds(xs: Array<Float>) -> String: "float"',
      'fn flag() -> Bool: true',
    ],
    members: {
      alone: '`${kind(1)},${kind(1.5)},${kind(2)}`',
      inCollections: '`${kinds([1])},${kinds([1.5])},${kinds([2, 3])}`',
      inBranches:
        '`${kind(if flag(): 1 else: 2)},${kind(if flag(): 1.5 else: 2.5)},${kind(match 1: case _: 2)}`',
    },
  },
  {
    // §6.4: a local `fn` captures as the lambda bound at its point does (B89).
    name: 'capturingFunctions',
    type: 'Int',
    outcome: '13',
    declarations: [
      'fn byLocal() -> Int:',
      '  let count = 10',
      '  fn bump(by: Int) -> Int:',
      '    count += by',
      '    count',
      '  bump(1)',
      '  bump(2)',
      'fn byLambda() -> Int:',
      '  let count = 10',
      '  const bump = fn(by: Int) -> Int: { count += by; count }',
      '  bump(1)',
      '  bump(2)',
    ],
    members: {
      local: 'byLocal()',
      lambda: 'byLambda()',
    },
  },
  {
    // §10.2: a comparison operator calls its function, the reversed ones through it.
    name: 'comparisonOperators',
    type: 'String',
    outcome: '"true,false,true,true"',
    declarations: [
      'struct Rank { n: Int }',
      'fn op_compare(left: Rank, right: Rank) -> Int: left.n - right.n',
    ],
    members: {
      operators:
        '`${Rank{n: 1} < Rank{n: 2}},${Rank{n: 1} > Rank{n: 2}},${Rank{n: 2} >= Rank{n: 2}},${Rank{n: 1} <= Rank{n: 2}}`',
      calls:
        '`${op_compare(Rank{n: 1}, Rank{n: 2}) < 0},${op_compare(Rank{n: 1}, Rank{n: 2}) > 0},${op_compare(Rank{n: 2}, Rank{n: 2}) >= 0},${op_compare(Rank{n: 1}, Rank{n: 2}) <= 0}`',
    },
  },
];

export const checkedSets: readonly CheckedEquivalence[] = [
  {
    // §5.2: a getter read is checked as its call is: what it gives fits where the call's would.
    name: 'getterResultMismatch',
    codes: [5001],
    declarations: [
      'struct Bin { items: Array<Int> }',
      'fn get empty(self: Bin) -> Bool: self.items.length() == 0',
    ],
    members: {
      getter: ['fn subject(b: Bin) -> Int: b.empty'],
      call: ['fn subject(b: Bin) -> Int: empty(b)'],
    },
  },
  {
    // §6.2: a method read without its call is refused alike wherever the read stands (B22).
    name: 'methodRead',
    codes: [5504],
    declarations: ['struct Scale { by: Int }', 'fn times(self: Scale, x: Int) -> Int: self.by * x'],
    members: {
      bound: ['fn subject() -> Int:', '  const f = Scale{by: 2}.times', '  f(1)'],
      argument: ['fn subject() -> Array<Int>: [1, 2].map(Scale{by: 2}.times)'],
    },
  },
  {
    // §7.1: a discarded value and an unused constant hold what they are given alike (B196).
    name: 'discardedMismatch',
    codes: [5001],
    declarations: ['fn wanted(x: Int) -> Int: x'],
    members: {
      discarded: ['fn subject():', '  _ = wanted("x")'],
      constant: ['fn subject():', '  const unused = wanted("x")', '  _ = unused'],
      statement: ['fn subject():', '  wanted("x")'],
    },
  },
  {
    // §6.3: no overload taking the argument is one error, however the argument is produced.
    name: 'noOverload',
    codes: [5002],
    declarations: ['fn kind(x: Int) -> String: "int"', 'fn kind(x: Float) -> String: "float"'],
    members: {
      literal: ['fn subject() -> String: kind("s")'],
      bound: ['fn subject() -> String:', '  const s = "s"', '  kind(s)'],
      branch: ['fn subject(c: Bool) -> String: kind(if c: "s" else: "t")'],
    },
  },
];
