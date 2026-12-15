/**
 * Every shorthand the spec defines beside the form it stands for (research/bug-history.md, P4: two
 * spellings of one meaning got different verdicts or results). A set holds the short form, the
 * spelled-out one, and where the spec gives more, each further spelling; the sets of forms.ts
 * (field shorthand, templates, trailing lambdas, operators, compound assignment, defaults, updated
 * copies) are not repeated here.
 */

import type { RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // §4.1: `T?` is sugar for `T | None`, which the prelude names `Optional<T>`.
    name: 'optionalSpellings',
    type: 'Int',
    outcome: '8',
    declarations: [
      'fn optionalBySugar(x: Int?) -> Int: x ?? 1',
      'fn optionalByUnion(x: Int | None) -> Int: x ?? 1',
      'fn optionalByName(x: Optional<Int>) -> Int: x ?? 1',
      'fn absent() -> Int?: none',
    ],
    members: {
      sugar: 'optionalBySugar(7) + optionalBySugar(absent())',
      union: 'optionalByUnion(7) + optionalByUnion(absent())',
      named: 'optionalByName(7) + optionalByName(absent())',
    },
  },
  {
    // §6.4: every function type is `Fn<Args, Result, Kind, Send>`, `fn(A, B) -> R` its sugar.
    name: 'functionTypeSpellings',
    type: 'Int',
    outcome: '11',
    declarations: [
      'fn fnBySugar(f: fn(Int, Int) -> Int) -> Int: f(5, 6)',
      'fn fnByFn(f: Fn<(Int, Int), Int>) -> Int: f(5, 6)',
      'fn fnBySendable(f: sendable fn(Int, Int) -> Int) -> Int: f(5, 6)',
      'fn fnBySendableFn(f: Fn<(Int, Int), Int, Never, Never>) -> Int: f(5, 6)',
    ],
    members: {
      sugar: 'fnBySugar(fn(a, b): a + b)',
      fn: 'fnByFn(fn(a, b): a + b)',
      sendable: 'fnBySendable(fn(a, b): a + b)',
      sendableFn: 'fnBySendableFn(fn(a, b): a + b)',
    },
  },
  {
    // §10.2: `x op= y` is `x = x op y`, for each operator keeping its operands' type.
    name: 'compoundAssignments',
    type: 'String',
    outcome: '"6,2,8,0,ab"',
    members: {
      compound:
        '{ let a = 4; a += 2; let b = 4; b -= 2; let c = 4; c *= 2; let e = 4; e %= 2; let s = "a"; s += "b"; `${a},${b},${c},${e},${s}` }',
      spelledOut:
        '{ let a = 4; a = a + 2; let b = 4; b = b - 2; let c = 4; c = c * 2; let e = 4; e = e % 2; let s = "a"; s = s + "b"; `${a},${b},${c},${e},${s}` }',
    },
  },
  {
    // §10.2: `x[k]` calls `op_index(x, k)`, chosen as the method call `x.op_index(k)` is.
    name: 'indexReads',
    type: 'Int',
    outcome: '30',
    declarations: [
      'struct Ledger { base: Int }',
      'fn op_index(self: Ledger, key: Int) -> Int: self.base * key',
    ],
    members: {
      indexed: 'Ledger{base: 10}[3]',
      function: 'op_index(Ledger{base: 10}, 3)',
      method: 'Ledger{base: 10}.op_index(3)',
    },
  },
  {
    // §10.2: `x[k] = v` calls `op_setIndex(&x, k, v)`, and `x[k] op= v` reads and writes through
    // both.
    name: 'indexWrites',
    type: 'Int',
    outcome: '9',
    declarations: [
      'struct Tally { total: Int }',
      'fn op_index(self: Tally, key: Int) -> Int: self.total',
      'fn op_setIndex(self: &Tally, key: Int, value: Int): self.total = value + key',
    ],
    members: {
      assigned: '{ let t = Tally{total: 0}; t[1] = 8; t.total }',
      function: '{ let t = Tally{total: 0}; op_setIndex(&t, 1, 8); t.total }',
      compound: '{ let t = Tally{total: 4}; t[1] += 4; t.total }',
    },
  },
  {
    // §3.2: an indented block builds what the brace or bracket literal of its lines builds.
    name: 'indentedValues',
    type: 'String',
    outcome: '"api:2:80,443:debug"',
    declarations: [
      'struct Service { name: String, replicas: Int = 2, ports: Array<Int>, env: Map<String, String> }',
      'fn indented() -> Service:',
      '  const s = Service:',
      '    name: "api"',
      '    ports:',
      '      - 80',
      '      - 443',
      '    env:',
      '      "LOG_LEVEL": "debug"',
      '  s',
      'fn braced() -> Service:',
      '  Service{name: "api", ports: [80, 443], env: ["LOG_LEVEL": "debug"]}',
      'fn serviceShown(s: Service) -> String:',
      '  `${s.name}:${s.replicas}:${s.ports.map { String(it) }.join(",")}:${s.env["LOG_LEVEL"] ?? "-"}`',
    ],
    members: {
      indented: 'serviceShown(indented())',
      braced: 'serviceShown(braced())',
    },
  },
  {
    // §5.2: a field written as an indented block of field declarations is an anonymous struct.
    name: 'nestedStructField',
    type: 'Int',
    outcome: '7',
    declarations: [
      'struct Sugared:',
      '  retry:',
      '    times: Int',
      '    backoff: Int',
      'struct Written { retry: { times: Int, backoff: Int } }',
    ],
    members: {
      sugar:
        '{ const s = Sugared{retry: struct{times: 3, backoff: 4}}; s.retry.times + s.retry.backoff }',
      written:
        '{ const s = Written{retry: struct{times: 3, backoff: 4}}; s.retry.times + s.retry.backoff }',
    },
  },
  {
    // §5.2: a single field's value may be given by position.
    name: 'positionalField',
    type: 'Int',
    outcome: '2',
    declarations: ['struct Secret { n: Int }'],
    members: {
      positional: 'Secret{2}.n',
      named: 'Secret{n: 2}.n',
      shorthand: '{ const n = 2; Secret{n}.n }',
    },
  },
  {
    // §6.1: a rest parameter is sugar for an array, `...xs` at a call spreading into it.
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
    // §3.1: a duration literal is sugar for the `Duration` it counts in milliseconds.
    name: 'durationLiterals',
    type: 'Bool',
    outcome: 'true',
    declarations: ["import Duration from '/std/time'"],
    members: {
      seconds: '5s == Duration{value: 5000}',
      milliseconds: '5000ms == Duration{value: 5000}',
      minutes: '2m == Duration{value: 120000}',
    },
  },
  {
    // §6.5: the short form `g f(args)` is `g { f(args) }`.
    name: 'trailingShortForm',
    type: 'Int',
    outcome: '6',
    declarations: ['fn twice(f: fn() -> Int) -> Int: f() + f()', 'fn three(n: Int) -> Int: n'],
    members: {
      short: 'twice three(3)',
      block: 'twice { three(3) }',
      argument: 'twice(fn(): three(3))',
    },
  },
  {
    // §8.4: `T(x)` is sugar for `T.from(x)`.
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
    // §6.4: a local `fn` declaration is a lambda bound to a `const` at that point.
    name: 'localFunctions',
    type: 'Int',
    outcome: '15',
    declarations: [
      'fn localByDeclaration(base: Int) -> Int:',
      '  fn added(x: Int) -> Int: x + base',
      '  added(1) + added(4)',
      'fn localByLambda(base: Int) -> Int:',
      '  const added = fn(x: Int) -> Int: x + base',
      '  added(1) + added(4)',
    ],
    members: {
      declaration: 'localByDeclaration(5)',
      lambda: 'localByLambda(5)',
    },
  },
  {
    // §5.2: a field read by its key names the field, `s["x"]` as `s.x`.
    name: 'keyedFieldReads',
    type: 'Int',
    outcome: '5',
    declarations: ['struct Spot { x: Int, y: Int }'],
    members: {
      dotted: 'Spot{x: 2, y: 3}.x + Spot{x: 2, y: 3}.y',
      keyed: 'Spot{x: 2, y: 3}["x"] + Spot{x: 2, y: 3}["y"]',
    },
  },
  {
    // §13.1: a namespace-qualified call is the call of the name it qualifies.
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
    // §5.3: a variant's field with a default is the default where its call leaves it out.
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
    // §5.2, §5.4: a shared struct's field is read alike through `->`, a dereference and its key.
    name: 'sharedReads',
    type: 'Int',
    outcome: '9',
    declarations: ['shared struct Counter { n: Int }'],
    members: {
      arrow: '{ const c = new Counter{n: 3}; c->n * 3 }',
      dereferenced: '{ const c = new Counter{n: 3}; (*c).n * 3 }',
      keyed: '{ const c = new Counter{n: 3}; (*c)["n"] * 3 }',
    },
  },
  {
    // §5.5: an annotation of one field takes its value by position, as a struct literal does.
    name: 'annotationShortForm',
    type: 'String',
    outcome: '"{\\"user_id\\":1}"',
    declarations: [
      "import * as json from '/std/json'",
      'struct ShortNamed { userId: Int @json.JsonName{"user_id"} }',
      'struct LongNamed { userId: Int @json.JsonName{name: "user_id"} }',
    ],
    members: {
      short: 'json.stringify(ShortNamed{userId: 1})',
      long: 'json.stringify(LongNamed{userId: 1})',
    },
  },
];
