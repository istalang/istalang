/**
 * Spellings the spec gives one meaning (../equivalences.ts): sugar and its core, a call and the
 * forms that make one, a generic and its instance, an alias and what it names.
 */

import type { CheckedEquivalence, RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // §6.2: a method call is a call of the function whose first parameter takes the receiver.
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
    // §10.2: an operator calls its operator function.
    name: 'operatorFunction',
    type: 'Coins',
    outcome: '{"n":5}',
    declarations: [
      'struct Coins { n: Int }',
      'fn op_add(left: Coins, right: Coins) -> Coins: Coins{n: left.n + right.n}',
    ],
    members: {
      operator: 'Coins{n: 2} + Coins{n: 3}',
      function: 'op_add(Coins{n: 2}, Coins{n: 3})',
      compound: '{ let c = Coins{n: 2}; c += Coins{n: 3}; c }',
    },
  },
  {
    // §5.2: `Pair{first}` is short for `Pair{first: first}`.
    name: 'shorthandFields',
    type: 'Couple',
    outcome: '{"first":1,"second":"b"}',
    declarations: ['struct Couple { first: Int, second: String }'],
    members: {
      shorthand: '{ const first = 1; const second = "b"; Couple{first, second} }',
      spelledOut: '{ const first = 1; const second = "b"; Couple{first: first, second: second} }',
      reordered: 'Couple{second: "b", first: 1}',
    },
  },
  {
    // §6.5: a trailing lambda is the call's last argument, `it` its one parameter.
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
    // §8.1: a generic function at a type argument is its body with the argument substituted.
    name: 'instantiation',
    type: 'Int',
    outcome: '5',
    declarations: [
      'fn headOr<T>(xs: Array<T>, fallback: T) -> T: xs.at(0) ?? fallback',
      'fn headOrInt(xs: Array<Int>, fallback: Int) -> Int: xs.at(0) ?? fallback',
    ],
    members: {
      inferred: 'headOr([5, 6], 0)',
      explicit: 'headOr<Int>([5, 6], 0)',
      substituted: 'headOrInt([5, 6], 0)',
    },
  },
  {
    // §4.6: an alias is the type it names.
    name: 'aliasExpansion',
    type: 'Int',
    outcome: '4',
    declarations: [
      'type Pairing = (Int, String)',
      'fn sizedAlias(p: Pairing) -> Int: { const n, s = p; n + s.length() }',
      'fn sizedExpanded(p: (Int, String)) -> Int: { const n, s = p; n + s.length() }',
    ],
    members: {
      alias: 'sizedAlias((1, "abc"))',
      expansion: 'sizedExpanded((1, "abc"))',
      aliasedValue: '{ const p: Pairing = (1, "abc"); sizedExpanded(p) }',
    },
  },
  {
    // §10.4, §11.1: `x ?? d` gives `x` unless it is none, as a test or a match on it does.
    name: 'fallbackForms',
    type: 'Int',
    outcome: '10',
    declarations: [
      'fn present(given: Bool) -> Int?: if given: 7 else: none',
      'fn matched(x: Int?) -> Int:',
      '  match x:',
      '    case None: 3',
      '    case v: v',
      'fn tested(x: Int?) -> Int: if x is not None: x else: 3',
    ],
    members: {
      operator: '(present(true) ?? 3) + (present(false) ?? 3)',
      matched: 'matched(present(true)) + matched(present(false))',
      tested: 'tested(present(true)) + tested(present(false))',
    },
  },
  {
    // §11.2: a comprehension gives what the loop it is would collect.
    name: 'comprehensionLoop',
    type: 'Array<Int>',
    outcome: '[2,6]',
    declarations: [
      'fn collected(xs: Array<Int>) -> Array<Int>:',
      '  let out: Array<Int> = []',
      '  for x in xs:',
      '    if x % 2 == 1: out.push(x * 2)',
      '  out',
    ],
    members: {
      comprehension: '[for x in [1, 2, 3] if x % 2 == 1: x * 2]',
      methods: '[1, 2, 3].filter { it % 2 == 1 }.map { it * 2 }',
      loop: 'collected([1, 2, 3])',
    },
  },
  {
    // §11.1: an `if` on a Bool is a match on its two values.
    name: 'conditionForms',
    type: 'String',
    outcome: '"big,small"',
    declarations: [
      'fn byIf(n: Int) -> String: if n > 2: "big" else: "small"',
      'fn byMatch(n: Int) -> String:',
      '  match n > 2:',
      '    case true: "big"',
      '    case false: "small"',
      'fn byStatements(n: Int) -> String:',
      '  if n > 2:',
      '    return "big"',
      '  "small"',
    ],
    members: {
      ifExpression: 'byIf(5) + "," + byIf(1)',
      matchOnBool: 'byMatch(5) + "," + byMatch(1)',
      earlyReturn: 'byStatements(5) + "," + byStatements(1)',
    },
  },
  {
    // §6.1: a named argument binds the parameter of its name, wherever it stands.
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
    // §6.1, §5.2: a default left out is the default given.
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
    // §3.1, §10.2: a template appends each part as `+` does.
    name: 'templateParts',
    type: 'String',
    outcome: '"a7b"',
    members: {
      template: '{ const n = 7; `a${n}b` }',
      appended: '{ const n = 7; "a" + n + "b" }',
      converted: '{ const n = 7; "a" + String(n) + "b" }',
    },
  },
  {
    // §5.2: an updated copy is the literal naming every field.
    name: 'updatedCopy',
    type: 'Order',
    outcome: '{"id":1,"label":"b","qty":4}',
    declarations: ['struct Order { id: Int, label: String, qty: Int }'],
    members: {
      updated: '{ const base = Order{id: 1, label: "a", qty: 4}; Order{...base, label: "b"} }',
      spelledOut:
        '{ const base = Order{id: 1, label: "a", qty: 4}; Order{id: base.id, label: "b", qty: base.qty} }',
    },
  },
];

export const checkedSets: readonly CheckedEquivalence[] = [
  {
    // §7.1: a constant is never assigned, however the assignment is spelled.
    name: 'constantAssigned',
    codes: [5008],
    declarations: ['fn subject() -> Int:', '  const x = 1'],
    members: {
      assignment: ['  x = 2', '  x'],
      compound: ['  x += 2', '  x'],
    },
  },
  {
    // §6.2: a method call's arguments are checked as the plain call's.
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
    // §10.2: an operator with no function for its operands is the call that finds none.
    name: 'operatorMissing',
    codes: [5016],
    declarations: ['struct Coins { n: Int }'],
    members: {
      operator: ['fn subject() -> Coins: Coins{n: 1} + Coins{n: 2}'],
      compound: ['fn subject() -> Coins:', '  let c = Coins{n: 1}', '  c += Coins{n: 2}', '  c'],
    },
  },
];
