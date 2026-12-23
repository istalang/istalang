/**
 * Constant calls (§5.1) end to end over the real side runner, for what no conformance marker can
 * state: a call reaching a mistake or its own constant runs nothing, checking never throws whatever
 * a call reaches, and an edit elsewhere runs nothing again.
 */

import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { brokenText } from '../../../../../../test/broken.ts';
import type { SideProgramRunner } from '../../../../../definition/run/side-programs.ts';
import { codesIn } from '../../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { testSideRunner } from '../../../../../runtime/host/side-program.test-kit.ts';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { checkerOf, diagnose } from '../../../../compile.ts';

/** The tests' runner, counting the side programs it runs. */
function countingRunner() {
  let runs = 0;
  const runner: SideProgramRunner = {
    run: (program) => {
      runs += 1;
      return testSideRunner.run(program);
    },
  };
  return { runner, runs: () => runs };
}

/** The codes every module of `files` reports, and how many of its constants' calls ran. */
function checkedAcross(files: Record<string, string>) {
  const { runner, runs } = countingRunner();
  const program = stdProgramOf(files, undefined, Object.keys(files), runner);
  const codes = codesIn([...diagnose(program).values()].flatMap(({ diagnostics }) => diagnostics));
  return { codes, runs: runs() };
}

/** The codes every module of `files` reports, its constants' calls run. */
function codesAcross(files: Record<string, string>): readonly number[] {
  return checkedAcross(files).codes;
}

const apply = 'fn apply(f: fn() -> Int) -> Int: f()';
const bad = 'fn bad() -> Int: nope()';

/** A function with a mistake reaches the call as a value, never written in the callee's code. */
const mistypedValues: Record<string, Record<string, string>> = {
  'an argument naming it': { main: `${apply}\n${bad}\nconst x = apply(bad)\n` },
  "an argument from another module whose text doesn't parse": {
    main: `from './lib' import bad\n${apply}\nconst x = apply(bad)\n`,
    lib: 'fn bad() -> Int: 1 +\n',
  },
  'an argument from another module whose names hold an error': {
    main: `from './lib' import bad\n${apply}\nconst x = apply(bad)\n`,
    lib: [
      'enum E { A(n: Int) }',
      'const n = 1',
      'fn bad() -> Int:',
      '  match E.A(2):',
      '    case A(n): n',
      '',
    ].join('\n'),
  },
  'an argument from another module': {
    main: `from './lib' import bad\n${apply}\nconst x = apply(bad)\n`,
    lib: `${bad}\n`,
  },
  'a field of an argument constant': {
    main: `struct R { run: fn() -> Int }\n${bad}\nfn call(r: R) -> Int: r.run()\nconst r = R{run: bad}\nconst x = call(r)\n`,
  },
  'a `break` outside a loop': {
    main: `${apply}\nfn bad() -> Int:\n  break\n  1\nconst x = apply(bad)\n`,
  },
  'a mistyped constant in its body': {
    main: `${apply}\nfn bad() -> Int:\n  const s: String = 1\n  s.length()\nconst x = apply(bad)\n`,
  },
  'a tuple pattern over no tuple': {
    main: `${apply}\nfn bad() -> Int:\n  const (a, b) = 1\n  a\nconst x = apply(bad)\n`,
  },
  'a spread of no array': {
    main: `${apply}\nfn bad() -> Int:\n  const a = [...1]\n  a[0]\nconst x = apply(bad)\n`,
  },
  'a constant it reads': {
    main: `${apply}\nconst g: Int = "s"\nfn bad() -> Int: g\nconst x = apply(bad)\n`,
  },
  "an argument's `any` value": {
    main: [
      'struct S { a: Int }',
      'fn toString(self: S) -> String: nope()',
      'fn held() -> any(Stringable): S{a: 1}',
      'fn show(v: any(Stringable)) -> String: String(v)',
      'const a = held()',
      'const x = show(a)',
    ].join('\n'),
  },
};

/** A type declared with a mistake in another module, laid out by lowering the call. */
const mistypedTypes: Record<string, Record<string, string>> = {
  "a struct the callee's signature reads": {
    main: "from './lib' import Q\nfn size(q: Q?) -> Int: 1\nconst y = size(none)\n",
    lib: 'struct Q { a: Int, b: Nope }\n',
  },
  'an enum only its result reads': {
    main: "from './lib' import E\nfn made() -> E?: none\nconst y = made()\n",
    lib: 'enum E { A(b: Nope) }\n',
  },
};

const ap = 'fn ap(f: fn(Int) -> Int) -> Int: f(1)';

/** Two constants of one name (4005), whose calls or the lambdas they hold each reach lowering. */
const declaredTwice: Record<string, Record<string, string>> = {
  'each a call given a lambda': {
    main: `${ap}\nconst held = ap(fn(n: Int) -> Int: n)\nconst held = ap(fn(n: Int) -> Int: n)\n`,
  },
  'by a tuple pattern': {
    main: `${ap}\nconst (a, b) = (ap(fn(n: Int) -> Int: n), 2)\nconst (a, c) = (ap(fn(n: Int) -> Int: n), 2)\n`,
  },
  'in a module the calls get their lambdas from': {
    main: `from './lib' import f, g\n${ap}\nconst x = ap(f)\nconst y = ap(g)\n`,
    lib: 'const (a, f) = (1, fn(n: Int) -> Int: n)\nconst (a, g) = (2, fn(n: Int) -> Int: n)\n',
  },
};

/** An annotation on code the call reaches, reading the constant the call computes. */
const annotationsReadingBack: Record<string, string> = {
  'on the callee': [
    'struct Tag { v: Int }',
    '@Tag{v: c}',
    'fn made() -> Int: 1',
    'const c = made()',
  ].join('\n'),
  'on a function the callee calls': [
    'struct Tag { v: Int }',
    '@Tag{v: c}',
    'fn helper() -> Int: 1',
    'fn made() -> Int: helper()',
    'const c = made()',
  ].join('\n'),
};

describe("a constant's call", () => {
  it.each([
    ['directly', ['fn f() -> Int: x', 'const x: Int = f()']],
    [
      'through a function it calls',
      ['fn h() -> Int: x', 'fn f() -> Int: h()', 'const x: Int = f()'],
    ],
    [
      "through a constant's lambda",
      ['const g = fn() -> Int: x', 'fn f() -> Int: g()', 'const x: Int = f()'],
    ],
  ])('reaching its own constant %s is a cycle (5027), and runs nothing', (_, lines) => {
    expect(checkedAcross({ main: lines.join('\n') })).toEqual({ codes: [5027], runs: 0 });
  });

  it.each([
    ['in a body', ['fn f() -> Int: "no"'], 5001],
    ['in a callee', ['fn g() -> Int: "no"', 'fn f() -> Int: g()'], 5001],
    ["of the item's whole check", ['@BlocksRelease', 'fn f() -> Int: 1'], 5958],
    [
      "of a callee's item's whole check",
      ['@BlocksRelease', 'fn g() -> Int: 1', 'fn f() -> Int: g()'],
      5958,
    ],
    [
      "of its module's names",
      [
        'enum E { A(n: Int) }',
        'const n = 1',
        'fn f() -> Int:',
        '  match E.A(2):',
        '    case A(n): n',
      ],
      4025,
    ],
  ])('reaching an error %s reports only the error, and runs nothing', (_, callee, code) => {
    const main = [...callee, 'const x = f()', 'const y = x'].join('\n');
    expect(checkedAcross({ main })).toEqual({ codes: [code], runs: 0 });
  });

  it.each(Object.entries(mistypedValues))(
    'reports only the mistake of a function it gets through %s',
    (_, files) => {
      // 4000: an undeclared name. The constant calling into it reports nothing more.
      expect(codesAcross(files)).toEqual([expect.any(Number)]);
    },
  );

  it.each(Object.entries(mistypedTypes))(
    'reports only the mistake of %s, declared in another module',
    (_, files) => {
      expect(codesAcross(files)).toEqual([4000]);
    },
  );

  it.each(Object.entries(declaredTwice))(
    'reports only the duplicate (4005) of a constant declared twice, %s, and runs the first alone',
    (_, files) => {
      expect(checkedAcross(files)).toEqual({ codes: [4005], runs: 1 });
    },
  );

  // Lowering the callee writes its annotations' values, which read the constant computing: an
  // annotation reading itself through a constant, reported at it (5961, rules/annotations/cycles.ts).
  it.each(Object.entries(annotationsReadingBack))(
    'reports the cycle where an annotation %s reads it',
    (_, main) => {
      expect(codesAcross({ main }).filter((code) => code !== 5027)).toEqual([5961]);
    },
  );

  it('reports only the failure of a constant a function it gets reads', () => {
    const main = `${apply}\nfn boom() -> Int: panic("x")\nconst g = boom()\nfn read() -> Int: g\nconst x = apply(read)\n`;
    // 5970: the panic, at `boom()`.
    expect(codesAcross({ main })).toEqual([5970]);
  });

  it('runs nothing again after an edit leaving what it runs as it was', () => {
    const { runner: counting, runs } = countingRunner();
    const main = 'fn made() -> Int: 1\nconst c = made()\n';
    const before = stdProgramOf({ main }, undefined, ['main'], counting);
    diagnose(before);
    expect(runs()).toBe(1);
    const appended = { main: `${main}fn unrelated() -> Int: 2\n` };
    const after = stdProgramOf(appended, before, ['main'], counting);
    // As an editor checks an edit: after the snapshot before it, whose runs it takes over.
    checkerOf(after, { previous: before });
    diagnose(after);
    expect(runs()).toBe(1);
  });

  it('never throws, however a module holding constant calls and what they reach is broken', () => {
    const folder = 'test/conformance/05-declarations/01-top-level-declarations';
    const texts = ['called-constants.test.ista', 'called-constant-functions.test.ista'].map(
      (name) => readFileSync(`${folder}/${name}`, 'utf8'),
    );
    const lib = `${apply}\nstruct Q { a: Int }\nfn sized(q: Q?) -> Int: 1\n`;
    const caller =
      "from './lib' import apply, Q, sized\nfn one() -> Int: 1\nconst x = apply(one)\nconst y = sized(none)\n";
    fc.assert(
      fc.property(brokenText([...texts, caller]), brokenText([lib]), (main, broken) => {
        expect(() => codesAcross({ main, lib: broken })).not.toThrow();
      }),
      { numRuns: 40 },
    );
  });
});
