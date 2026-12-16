/**
 * §6: every way one call may be written gives the call's value and verdict. A method is the
 * function taking its receiver first (§6.2), a getter read is its call (§5.2), named and default
 * arguments bind as positional ones (§6.1), a rest parameter collects into its array (§6.1), a
 * trailing lambda in each form is the last argument (§6.5), a local `fn` is a lambda bound at its
 * point (§6.4), `T(x)` is `T.from(x)` (§8.4), a qualified name is the name (§13.1), and the
 * overload a value chooses is the same however the value is produced (§6.3). Each pair once got
 * two verdicts (research/bug-history.md, P4: B22, B88, B89, B182, B187, B196, B236). A member may
 * hold several probes of one rule in one value, keeping the quick tier's count of runs down.
 */

import type { CheckedEquivalence, RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // A method call is a call of the function whose first parameter takes the receiver.
    name: 'methodCall',
    type: 'Int',
    outcome: '14',
    declarations: [
      'struct Gauge { level: Int }',
      'fn scaled(self: Gauge, by: Int) -> Int: self.level * by',
    ],
    members: {
      method: 'Gauge{level: 7}.scaled(2)',
      function: 'scaled(Gauge{level: 7}, 2)',
      named: 'scaled(Gauge{level: 7}, by: 2)',
    },
  },
  {
    // A getter read `x.g` is the call `g(x)`, made on every read, as an argument too (B88).
    name: 'getterReads',
    type: 'String',
    outcome: '"true,true,3"',
    declarations: [
      'struct Bin { items: Array<Int> }',
      'fn get empty(self: Bin) -> Bool: self.items.length() == 0',
      'fn get size(self: Bin) -> Int: self.items.length()',
      'fn id<T>(x: T) -> T: x',
      'fn bin(items: Array<Int>) -> Bin: Bin{items}',
    ],
    members: {
      getter: '`${bin([]).empty},${id(bin([]).empty)},${id(bin([1, 2, 3]).size)}`',
      call: '`${empty(bin([]))},${id(empty(bin([])))},${id(size(bin([1, 2, 3])))}`',
    },
  },
  {
    // A method on a literal receiver is the plain call with the literal first (B182).
    name: 'literalReceivers',
    type: 'String',
    outcome: '"3,4,2.5"',
    declarations: [
      'fn halved(self: Float) -> Float: self / 2.0',
      'fn charsOf(self: String) -> Int: self.length()',
    ],
    members: {
      method: '`${"abc".charsOf()},${[1, 2, 3, 4].length()},${5.0.halved()}`',
      function: '`${charsOf("abc")},${length([1, 2, 3, 4])},${halved(5.0)}`',
    },
  },
  {
    // A named argument binds the parameter of its name, wherever it stands (§6.1).
    name: 'namedArguments',
    type: 'Int',
    outcome: '-4',
    declarations: ['fn spanOf(start: Int, end: Int) -> Int: start - end'],
    members: {
      positional: 'spanOf(1, 5)',
      named: 'spanOf(start: 1, end: 5)',
      reordered: 'spanOf(end: 5, start: 1)',
      mixed: 'spanOf(1, end: 5)',
    },
  },
  {
    // A default left out is the default given, for a parameter and a field (§6.1, §5.2).
    name: 'defaultsGiven',
    type: 'Int',
    outcome: '9',
    declarations: [
      'fn retried(times: Int = 3) -> Int: times * 2',
      'struct Window { width: Int = 3 }',
    ],
    members: {
      leftOut: 'retried() + Window{}.width',
      given: 'retried(3) + Window{width: 3}.width',
      named: 'retried(times: 3) + Window{width: 3}.width',
    },
  },
  {
    // A variant's field with a default is the default where its call leaves it out (§5.3).
    name: 'variantDefaults',
    type: 'String',
    outcome: '"no reason"',
    declarations: [
      'enum Verdict { Approved, Rejected(by: String, reason: String = "no reason") }',
      'fn reasonOf(v: Verdict) -> String:',
      '  match v:',
      '    case Rejected(_, reason): reason',
      '    case Approved: "-"',
    ],
    members: {
      leftOut: 'reasonOf(Rejected("ana"))',
      positional: 'reasonOf(Rejected("ana", "no reason"))',
      named: 'reasonOf(Rejected(by: "ana", reason: "no reason"))',
    },
  },
  {
    // A rest parameter is sugar for an array, `...xs` at a call spreading into it.
    name: 'restParameters',
    type: 'Int',
    outcome: '6',
    declarations: [
      'fn summedRest(...xs: Array<Int>) -> Int: xs.reduce(0, fn(acc, x): acc + x)',
      'fn summedArray(xs: Array<Int>) -> Int: xs.reduce(0, fn(acc, x): acc + x)',
    ],
    members: {
      rest: 'summedRest(1, 2, 3)',
      spread: '{ const xs = [1, 2, 3]; summedRest(...xs) }',
      array: 'summedArray([1, 2, 3])',
    },
  },
  {
    // A trailing lambda is the call's last argument, `it` its one parameter (§6.5).
    name: 'trailingLambda',
    type: 'Array<Int>',
    outcome: '[2,3]',
    declarations: ['fn incremented(x: Int) -> Int: x + 1'],
    members: {
      shortForm: '[1, 2].map { it + 1 }',
      lambdaArgument: '[1, 2].map(fn(x): x + 1)',
      trailingWithParameters: '[1, 2].map fn(x): x + 1',
      namedFunction: '[1, 2].map(incremented)',
    },
  },
  {
    // The short form `g f(args)` is `g { f(args) }`, and nests from the right (§6.5).
    name: 'trailingShortForm',
    type: 'Int',
    outcome: '9',
    declarations: [
      'fn twice(f: fn() -> Int) -> Int: f() + f()',
      'fn plusOne(f: fn() -> Int) -> Int: f() + 1',
      'fn three(n: Int) -> Int: n',
    ],
    members: {
      short: 'twice three(3) + plusOne twice three(1)',
      block: 'twice { three(3) } + plusOne { twice { three(1) } }',
      argument: 'twice(fn(): three(3)) + plusOne(fn(): twice(fn(): three(1)))',
    },
  },
  {
    // A trailing lambda kept and called later reads what it names when it runs, in each form:
    // the short form, the block and the lambda in parentheses (§6.5, proposal 20).
    name: 'trailingReadsLater',
    type: '(Int, Int)',
    outcome: '[8,2]',
    declarations: [
      'fn laterSum(x: Int, y: Int) -> Int: x + y',
      'fn laterDifference(x: Int, y: Int) -> Int: x - y',
      'fn keptCall(esc f: fn() -> Int) -> fn() -> Int: f',
    ],
    members: {
      short:
        '({ let a = 4; const f = keptCall laterSum(a, 3); a = a + 1; f() }, { let a = 4; const f = keptCall laterDifference(a, 3); a = a + 1; f() })',
      block:
        '({ let a = 4; const f = keptCall { laterSum(a, 3) }; a = a + 1; f() }, { let a = 4; const f = keptCall { laterDifference(a, 3) }; a = a + 1; f() })',
      argument:
        '({ let a = 4; const f = keptCall(fn(): laterSum(a, 3)); a = a + 1; f() }, { let a = 4; const f = keptCall(fn(): laterDifference(a, 3)); a = a + 1; f() })',
    },
  },
  {
    // A local `fn` declaration is a lambda bound to a `const` at that point, captures included
    // (§6.4, B89).
    name: 'localFunctions',
    type: 'Int',
    outcome: '14',
    declarations: [
      'fn byDeclaration(base: Int) -> Int:',
      '  let count = base',
      '  fn bump(by: Int) -> Int:',
      '    count += by',
      '    count',
      '  bump(1) + bump(2)',
      'fn byLambda(base: Int) -> Int:',
      '  let count = base',
      '  const bump = fn(by: Int) -> Int: { count += by; count }',
      '  bump(1) + bump(2)',
    ],
    members: {
      declaration: 'byDeclaration(5)',
      lambda: 'byLambda(5)',
    },
  },
  {
    // `T(x)` is sugar for `T.from(x)` (§8.4).
    name: 'conversions',
    type: 'String',
    outcome: '"3.0,7,42,c4"',
    declarations: [
      'struct Celsius { degrees: Int }',
      'fn Celsius.from(degrees: Int) -> Celsius: Celsius{degrees}',
      'fn toString(self: Celsius) -> String: `c${self.degrees}`',
    ],
    members: {
      call: '`${Float(3)},${Int(7.9)},${String(42)},${Celsius(4)}`',
      from: '`${Float.from(3)},${Int.from(7.9)},${String.from(42)},${Celsius.from(4)}`',
    },
  },
  {
    // A namespace-qualified call is the call of the name it qualifies (§13.1).
    name: 'qualifiedCalls',
    type: 'Float',
    outcome: '3',
    declarations: ["import * as math, sqrt from '/std/math'"],
    members: {
      qualified: 'math.sqrt(9.0)',
      imported: 'sqrt(9.0)',
    },
  },
  {
    // The overload a value chooses is the same however the value is bound (B187).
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
    // The overload a literal chooses alone is the one it chooses inside a collection or a branch
    // producing the argument (B236).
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
];

export const checkedSets: readonly CheckedEquivalence[] = [
  {
    // A method call's arguments are checked as the plain call's.
    name: 'argumentMismatch',
    codes: [5001],
    declarations: [
      'struct Gauge { level: Int }',
      'fn scaled(self: Gauge, by: Int) -> Int: self.level * by',
    ],
    members: {
      method: ['fn subject() -> Int: Gauge{level: 1}.scaled("x")'],
      function: ['fn subject() -> Int: scaled(Gauge{level: 1}, "x")'],
    },
  },
  {
    // A getter read is checked as its call is: what it gives fits where the call's would.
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
    // A method read without its call is refused alike wherever the read stands (B22).
    name: 'methodRead',
    codes: [5504],
    declarations: ['struct Scale { by: Int }', 'fn times(self: Scale, x: Int) -> Int: self.by * x'],
    members: {
      bound: ['fn subject() -> Int:', '  const f = Scale{by: 2}.times', '  f(1)'],
      argument: ['fn subject() -> Array<Int>: [1, 2].map(Scale{by: 2}.times)'],
    },
  },
  {
    // A discarded value, an unused constant and a statement hold what they are given alike (B196).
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
    // No overload taking the argument is one error, however the argument is produced.
    name: 'noOverload',
    codes: [5002],
    declarations: ['fn kind(x: Int) -> String: "int"', 'fn kind(x: Float) -> String: "float"'],
    members: {
      literal: ['fn subject() -> String: kind("s")'],
      bound: ['fn subject() -> String:', '  const s = "s"', '  kind(s)'],
      branch: ['fn subject(c: Bool) -> String: kind(if c: "s" else: "t")'],
    },
  },
  {
    // A rest parameter refuses an item as its array parameter does (§6.1).
    name: 'restItemRefused',
    codes: [5001],
    members: {
      rest: [
        'fn summed(...xs: Array<Int>) -> Int: xs.length()',
        'fn subject() -> Int: summed(1, "x")',
      ],
      array: [
        'fn summed(xs: Array<Int>) -> Int: xs.length()',
        'fn subject() -> Int: summed([1, "x"])',
      ],
    },
  },
  {
    // A lambda's body is checked alike in every trailing form (§6.5).
    name: 'trailingFormsRefuse',
    codes: [5013],
    members: {
      block: ['fn subject() -> Array<Int>: [1].map { it.missing }'],
      declared: ['fn subject() -> Array<Int>: [1].map fn(x): x.missing'],
      argument: ['fn subject() -> Array<Int>: [1].map(fn(x): x.missing)'],
    },
  },
  {
    // `T(x)` refuses what `T.from(x)` refuses (§8.4).
    name: 'conversionRefused',
    codes: [5001],
    declarations: ['struct Kelvin { k: Int }', 'fn Kelvin.from(k: Int) -> Kelvin: Kelvin{k}'],
    members: {
      call: ['fn subject() -> Kelvin: Kelvin("x")'],
      from: ['fn subject() -> Kelvin: Kelvin.from("x")'],
    },
  },
];
