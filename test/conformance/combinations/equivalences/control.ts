/**
 * §10.1 and §11: every way one piece of control may be written runs alike. A one-line body is the
 * indented body of its one statement (§10.1), an `if` on a Bool is a match on its two values or an
 * early return (§11.1), and a comprehension gives what the loop it is would collect (§11.2). A
 * spelling against its long form once got two verdicts (research/bug-history.md, P4).
 */

import type { RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // A one-line body is the indented body of its statement.
    name: 'oneLineBody',
    type: 'Int',
    outcome: '11',
    declarations: [
      'fn inline(x: Int) -> Int: x * 2 + 1',
      'fn indentedBody(x: Int) -> Int:',
      '  x * 2 + 1',
      'fn returned(x: Int) -> Int:',
      '  return x * 2 + 1',
    ],
    members: {
      inline: 'inline(5)',
      indented: 'indentedBody(5)',
      returned: 'returned(5)',
    },
  },
  {
    // An `if` on a Bool is a match on its two values, or an early return.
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
    // A comprehension gives what the loop it is would collect.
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
];
