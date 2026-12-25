/**
 * The expansion rule (§8.1) through a requirement called on an `any`: the call counts as a call of
 * the function every value put into such an `any` would run, wherever the value is put in (§8.3).
 * Each case is one way a value enters an `any`; a check and a build report the cycle at the same
 * call, and neither follows it.
 */

import { describe, expect, it } from 'vitest';
import { testSideRunner } from '../../../../../runtime/host/side-program.test-kit.ts';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { compileProgram, diagnose } from '../../../../compile.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import { endlessBuilding, endlessIn } from './functions.test-kit.ts';

describe('endless instantiation through an any', () => {
  /** A requirement called on an `any`, growing, and a `Counter` to put in. */
  const dispatching = [
    'trait Loop { fn step<X>(self: Self, x: X) -> Int }',
    'fn run<X>(s: any(Loop), x: X) -> Int: s.step([x])',
    'struct Counter { n: Int }',
  ];

  /** A `Loop` that never comes back, for an `any` to hold before the `Counter` is assigned. */
  const quiet = ['struct Quiet { n: Int }', 'fn step<X>(self: Quiet, x: X) -> Int: 1'];
  const stepping = 'live async fn main() -> Int: step(Counter{n: 1}, 1)';

  /** The value put in by an assignment (§8.3: converted wherever an `any` is expected). */
  const assignedIntoAny = {
    'an assignment to a variable': [
      ...quiet,
      'fn step<X>(self: Counter, x: X) -> Int:',
      '  let s: any(Loop) = Quiet{n: 1}',
      '  s = self',
      '  run(s, x)',
      stepping,
    ],
    'an assignment to a field': [
      ...quiet,
      'struct Box { l: any(Loop) }',
      'fn step<X>(self: Counter, x: X) -> Int:',
      '  let b = Box{l: Quiet{n: 1}}',
      '  b.l = self',
      '  run(b.l, x)',
      stepping,
    ],
    'an assignment to an element': [
      ...quiet,
      'fn step<X>(self: Counter, x: X) -> Int:',
      '  let all: Array<any(Loop)> = [Quiet{n: 1}]',
      '  all[0] = self',
      '  run(all[0], x)',
      stepping,
    ],
    'an assignment through a & parameter': [
      ...quiet,
      'fn fill(slot: &any(Loop), c: Counter): slot = c',
      'fn step<X>(self: Counter, x: X) -> Int:',
      '  let s: any(Loop) = Quiet{n: 1}',
      '  fill(&s, self)',
      '  run(s, x)',
      stepping,
    ],
    'an assignment through a key naming several fields': [
      ...quiet,
      'struct Two { a: any(Loop), b: any(Loop) }',
      'fn put<K: keyof Two>(t: &Two, k: K, c: Counter): t[k] = c',
      'fn step<X>(self: Counter, x: X) -> Int:',
      '  let t = Two{a: Quiet{n: 1}, b: Quiet{n: 1}}',
      '  put(&t, "a", self)',
      '  run(t.a, x)',
      stepping,
    ],
    "an assignment, reached by a constant's call": [
      ...quiet,
      'fn step<X>(self: Counter, x: X) -> Int:',
      '  let s: any(Loop) = Quiet{n: 1}',
      '  s = self',
      '  run(s, x)',
      'const got = step(Counter{n: 1}, 1)',
      'live async fn main() -> Int: got',
    ],
  };

  /** Programs whose cycle comes back through a value put into an `any`, by who puts it in. */
  const putIntoAny = {
    'the witness itself': [
      'fn step<X>(self: Counter, x: X) -> Int: run(self, x)',
      'live async fn main() -> Int: run(Counter{n: 1}, 1)',
    ],
    'a constant alone': [
      'const held: any(Loop) = Counter{n: 1}',
      'fn step<X>(self: Counter, x: X) -> Int: run(held, x)',
      'live async fn main() -> Int: run(held, 1)',
    ],
    "a constant, reached by another constant's call": [
      'const held: any(Loop) = Counter{n: 1}',
      'fn step<X>(self: Counter, x: X) -> Int: run(held, x)',
      'const got = run(held, 1)',
      'live async fn main() -> Int: got',
    ],
    'a function its type parameter stands for the value in': [
      'fn wrap<T: Loop, X>(t: T, x: X) -> Int: run(t, x)',
      'fn step<X>(self: Counter, x: X) -> Int: wrap(self, x)',
      'live async fn main() -> Int: wrap(Counter{n: 1}, 1)',
    ],
    "a function reading it off a struct condition's field, called by a constant": [
      'struct Wrap { loop: Counter }',
      'fn wrap<S: { loop: Loop }>(s: S) -> any(Loop): s.loop',
      'const held = wrap(Wrap{loop: Counter{n: 1}})',
      'fn step<X>(self: Counter, x: X) -> Int: run(held, x)',
      'live async fn main() -> Int: run(held, 1)',
    ],
    ...assignedIntoAny,
  };

  it.each(Object.entries(putIntoAny))(
    'is reported by a check and by a build where a requirement is called on an any put in by %s',
    (_by, lines) => {
      const main = [...dispatching, ...lines].join('\n');
      const program = stdProgramOf({ main }, undefined, undefined, testSideRunner);
      const at = [`/pkg/main ${main.indexOf('s.step([x])')}: s.step([x])`];
      expect({ checked: endlessIn(diagnose(program)), built: endlessBuilding(program) }).toEqual({
        checked: at,
        built: at,
      });
    },
  );

  it('builds a requirement called on an any whose witnesses never come back', () => {
    const main = [
      ...dispatching,
      'const held: any(Loop) = Counter{n: 1}',
      'fn step<X>(self: Counter, x: X) -> Int: 1',
      'live async fn main() -> Int: run(held, 1)',
    ].join('\n');
    expect(compileProgram(stdProgramOf({ main }), idOf('main')).kind).toBe('compiled');
  });
});
