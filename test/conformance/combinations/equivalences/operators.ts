/**
 * §10.2 and §10.4: an operator is sugar for a named function, and every operator form for the
 * operator it abbreviates: `a + b` is `op_add(a, b)`, `x op= y` is `x = x op y` on every place,
 * `x[k]` and `x[k] = v` are `op_index` and `op_setIndex`, a comparison is `op_compare`'s sign, `??`
 * and an optional chain are the test they abbreviate. An operator against its call is where two
 * spellings once got different verdicts (research/bug-history.md, P4: B88, B106). A member may hold
 * several probes of one rule in one value, keeping the quick tier's count of runs down; a failure
 * then names the member, and its value tells the probes apart.
 */

import type { CheckedEquivalence, RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // An operator calls its operator function.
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
    // `x op= y` is `x = x op y`, for each operator keeping its operands' type.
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
    // A compound assignment through a shared struct's `->` and through a struct's key.
    name: 'compoundPlaces',
    type: 'String',
    outcome: '"5,4"',
    declarations: ['shared struct Odometer { count: Int }', 'struct Tallies { a: Int, b: Int }'],
    members: {
      compound:
        '{ const m = new Odometer{count: 3}; m->count += 2; let t = Tallies{a: 3, b: 1}; t["a"] += 1; `${m->count},${t.a}` }',
      spelledOut:
        '{ const m = new Odometer{count: 3}; m->count = m->count + 2; let t = Tallies{a: 3, b: 1}; t["a"] = t["a"] + 1; `${m->count},${t.a}` }',
    },
  },
  {
    // `x[k]` calls `op_index(x, k)`, chosen as the method call `x.op_index(k)` is.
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
    // `x[k] = v` calls `op_setIndex(&x, k, v)`, and `x[k] op= v` reads and writes through both.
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
    // A comparison operator calls `op_compare`, the reversed ones through it.
    name: 'comparisonOperators',
    type: 'String',
    outcome: '"true,false,true,true"',
    declarations: [
      'struct Rank { n: Int }',
      'fn op_compare(left: Rank, right: Rank) -> Int: left.n - right.n',
      'fn rank(n: Int) -> Rank: Rank{n}',
    ],
    members: {
      operators:
        '`${rank(1) < rank(2)},${rank(1) > rank(2)},${rank(2) >= rank(2)},${rank(1) <= rank(2)}`',
      calls:
        '`${op_compare(rank(1), rank(2)) < 0},${op_compare(rank(1), rank(2)) > 0},${op_compare(rank(2), rank(2)) >= 0},${op_compare(rank(1), rank(2)) <= 0}`',
    },
  },
  {
    // `x ?? d` gives `x` unless it is none, as a test or a match on it does (§10.4, §11.1).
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
    // `a?.b`, `a?.f()` and `a?.b.f()` read, call and chain on `a` when present, else give none.
    name: 'optionalChains',
    type: 'String',
    outcome: '"2,3,5|-1,-1,-1"',
    declarations: [
      'struct Keeper { n: Int, items: Array<Int> }',
      'fn keeperPlusOne(self: Keeper) -> Int: self.n + 1',
      'fn chained(h: Keeper?) -> String:',
      '  `${h?.n ?? -1},${h?.keeperPlusOne() ?? -1},${h?.items.at(0) ?? -1}`',
      'fn spelled(h: Keeper?) -> String:',
      '  if h is None: return "-1,-1,-1"',
      '  `${h.n},${h.keeperPlusOne()},${h.items.at(0) ?? -1}`',
      'fn absentKeeper() -> Keeper?: none',
    ],
    members: {
      chained: 'chained(Keeper{n: 2, items: [5]}) + "|" + chained(absentKeeper())',
      spelled: 'spelled(Keeper{n: 2, items: [5]}) + "|" + spelled(absentKeeper())',
    },
  },
  {
    // `x?->f` reads a shared struct's field through `*` when `x` is present (§5.4, §10.4).
    name: 'optionalArrow',
    type: 'Int',
    outcome: '4',
    declarations: [
      'shared struct Dial { level: Int }',
      'fn levelChained(g: Dial?) -> Int: g?->level ?? 0',
      'fn levelSpelled(g: Dial?) -> Int: if g is None: 0 else: g->level',
      'fn noGauge() -> Dial?: none',
    ],
    members: {
      chained: 'levelChained(new Dial{level: 4}) + levelChained(noGauge())',
      spelled: 'levelSpelled(new Dial{level: 4}) + levelSpelled(noGauge())',
    },
  },
];

export const checkedSets: readonly CheckedEquivalence[] = [
  {
    // An operator with no function for its operands is the call that finds none.
    name: 'operatorMissing',
    codes: [5016],
    declarations: ['struct Coins { n: Int }'],
    members: {
      operator: ['fn subject() -> Coins: Coins{n: 1} + Coins{n: 2}'],
      compound: ['fn subject() -> Coins:', '  let c = Coins{n: 1}', '  c += Coins{n: 2}', '  c'],
    },
  },
  {
    // A constant is never assigned, however the assignment is spelled (§7.1).
    name: 'constantAssigned',
    codes: [5008],
    declarations: ['fn subject() -> Int:', '  const x = 1'],
    members: {
      assignment: ['  x = 2', '  x'],
      compound: ['  x += 2', '  x'],
    },
  },
  {
    // A struct indexed by no key of it is refused alike read and written (§5.2).
    name: 'indexMissing',
    codes: [5001],
    declarations: ['struct Sealed { n: Int }'],
    members: {
      indexed: ['fn subject(s: Sealed) -> Int: s[0]'],
      compound: ['fn subject(s: Sealed) -> Int:', '  let t = s', '  t[0] += 1', '  0'],
    },
  },
];
