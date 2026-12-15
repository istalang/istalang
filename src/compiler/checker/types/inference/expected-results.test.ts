/**
 * Inference from what a value is expected to be (§8.1): a type variable binds to a recursive alias
 * as written (`Json`), and a generic function named as a value, or a witness, takes the result
 * type expected of it.
 */

import { describe, expect, it } from 'vitest';
import { reported } from '../../check.test-kit.ts';

describe('Json and function values inferred from what is expected', () => {
  const header = [
    "import * as json from '/std/json'",
    "import * as runtime from '/std/runtime'",
    "import Json from '/std/json'",
  ];

  it.each([
    [
      'a job that gives Json',
      [
        'extern live async fn fetch() -> Json',
        'ista async fn f() -> Json: await runtime.delegate fetch()',
      ],
    ],
    ['json.parse into Result<Json>', ['fn f(s: String) -> Result<Json>: json.parse(s)']],
    [
      'a generic function named as a value of an invariant result',
      [
        'struct Box<T: Inert> { w: Shared<T?> }',
        'fn mk<T: Inert>(data: T?) -> Box<T>: Box{w: new Shared<T?>{value: data}}',
        'fn f():',
        '  const g: fn(String?) -> Box<String?> = mk',
        '  ()',
      ],
    ],
    [
      'an optional type argument meeting a trait through its static make',
      [
        'struct G { n: Int = 0 }',
        'trait Node:',
        '  type Seen: Inert',
        '  fn Self.make(g: G, data: Self.Seen?) -> Self',
        'struct Box<T: Inert>:',
        '  w: Shared<T?>',
        '  type Seen = T?',
        'fn Box.make<T: Inert>(g: G, data: T?) -> Box<T>: Box{w: new Shared<T?>{value: data}}',
        'fn need<N: Node>(n: N): ()',
        'fn f(b: Box<String?>): need(b)',
      ],
    ],
  ])('checks %s', (_name, lines) => {
    expect(reported([...header, ...lines].join('\n')).codes).toEqual([]);
  });

  it('still refuses a function value whose result differs from the one expected', () => {
    const source = [
      'struct Box<T: Inert> { w: Shared<T?> }',
      'fn mk<T: Inert>(data: T?) -> Box<T>: Box{w: new Shared<T?>{value: data}}',
      'fn f():',
      '  const g: fn(String?) -> Box<Int> = mk',
      '  ()',
    ].join('\n');
    expect(reported(source).codes).not.toEqual([]);
  });
});
