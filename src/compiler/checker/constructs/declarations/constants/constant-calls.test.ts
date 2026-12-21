/**
 * A top-level constant's call of a function computes through the program's evaluator, asked once
 * with the closed instance and its arguments' forms, its answer the constant's value everywhere a
 * value is read; its failures are reported at the call, and nothing more where the failed constant
 * is read. A call is not run where what it reaches reads the constant back (5027) or has an error,
 * where its result holds a shared struct, or where its module is read as data; a checker made
 * without an evaluator reports each call as needing one. Calls in constants run by a real
 * evaluator are conformance tests (test/conformance/05-declarations/01-top-level-declarations/).
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import { reportedMessages } from '../../../check.test-kit.ts';
import type { ConstantEvaluation } from '../../../surface/declared/constants/constant-evaluator.ts';
import { checkProgram } from '../../../wiring/program/program-checking.ts';
import { checkedWithEvaluator, intData, intForm } from './constant-calls.test-kit.ts';

/** What asking a checker for another evaluator than its own throws. */
const anotherEvaluator = /another constant evaluator/u;

/** An evaluator answering every call with `evaluation`. */
const answering = (evaluation: ConstantEvaluation) => () => evaluation;

describe('a constant computed by a call', () => {
  it('asks the evaluator once for the closed instance and its arguments', () => {
    const { codes, asked, constantValue } = checkedWithEvaluator(
      [
        'fn wrap<T>(item: T, times: Int = 2) -> Array<T>: [item]',
        'const xs = wrap(3)',
        'const again = xs',
      ].join('\n'),
      answering({ form: { kind: 'array', elements: [intForm(3), intForm(3)] } }),
    );
    expect(codes).toEqual([]);
    expect(asked).toEqual([
      { name: 'wrap', typeArguments: ['Int'], args: [intForm(3), intForm(2)] },
    ]);
    const both = { kind: 'array', elements: [intData(3), intData(3)] };
    expect(constantValue('xs')).toEqual(both);
    expect(constantValue('again')).toEqual(both);
  });

  it('is read by a body, another constant, and as a map key', () => {
    const { codes, constantValue } = checkedWithEvaluator(
      [
        'fn three() -> Int: 3',
        'const k = three()',
        'const m = [k: "a", 3: "b"]',
        'const spread = [...[k], 4]',
        'fn useIt() -> Int: k + 1',
      ].join('\n'),
      answering({ form: intForm(3) }),
    );
    expect(codes).toEqual([]);
    expect(constantValue('m')).toEqual({
      kind: 'map',
      entries: [[intData(3), { kind: 'primitive', value: 'b' }]],
    });
    expect(constantValue('spread')).toEqual({ kind: 'array', elements: [intData(3), intData(4)] });
  });

  it('calls a function declared beside it, generic, with no cycle', () => {
    const { codes, asked } = checkedWithEvaluator(
      ['const rules = rulesOf<Int>()', 'fn rulesOf<T>() -> Array<T>: []'].join('\n'),
      answering({ form: { kind: 'array', elements: [] } }),
    );
    expect(codes).toEqual([]);
    expect(asked.map(({ name }) => name)).toEqual(['rulesOf']);
  });
});

describe('a call not run', () => {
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
  ])('reaching its own constant %s is a cycle (5027)', (_, lines) => {
    const { codes, asked } = checkedWithEvaluator(
      lines.join('\n'),
      answering({ form: intForm(1) }),
    );
    expect(codes).toEqual([5027]);
    expect(asked).toEqual([]);
  });

  it.each([
    ['in a body', ['fn f() -> Int: "no"'], 5001],
    ['in a callee', ['fn g() -> Int: "no"', 'fn f() -> Int: g()'], 5001],
    ["of the item's whole check", ['@BlocksRelease', 'fn f() -> Int: 1'], 5958],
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
  ])('reaching an error %s reports only the error', (_, callee, code) => {
    const { codes, asked } = checkedWithEvaluator(
      [...callee, 'const x = f()', 'const y = x'].join('\n'),
      answering({ form: intForm(1) }),
    );
    expect(codes).toEqual([code]);
    expect(asked).toEqual([]);
  });

  it('giving a shared struct is refused at the call (5976)', () => {
    const { codes, asked } = checkedWithEvaluator(
      ['shared struct Box { n: Int }', 'fn make() -> Box: new Box{n: 1}', 'const x = make()'].join(
        '\n',
      ),
      answering({ form: intForm(1) }),
    );
    expect(codes).toEqual([5976]);
    expect(asked).toEqual([]);
  });

  it('of a marked function, or giving live data, is reported by the kind rules alone', () => {
    const marked = checkedWithEvaluator(
      ['live fn now() -> Int: 1', 'const x = now()'].join('\n'),
      answering({ form: intForm(1) }),
    );
    const kinded = checkedWithEvaluator(
      ['fn noFutures() -> Array<Future<Int, Live>>: []', 'const x = noFutures()'].join('\n'),
      answering({ form: { kind: 'array', elements: [] } }),
    );
    expect([marked.codes, kinded.codes]).toEqual([[5606], [5609, 5616]]);
    expect([...marked.asked, ...kinded.asked]).toEqual([]);
  });

  it('in a module an app reads as data is refused (5975)', () => {
    const plain = stdProgramOf({ 'main.ista': 'fn v() -> String: "1.0"\nconst version = v()' });
    const data = {
      ...plain,
      constantChecks: [{ module: idOf('main.ista'), constant: 'version', check: () => [] }],
    };
    const { codes, asked } = checkedWithEvaluator('', answering({ form: intForm(1) }), data);
    expect(codes).toEqual([5975]);
    expect(asked).toEqual([]);
  });

  it("asks a program's checker for another evaluator than it was made with, as a broken invariant", () => {
    const program = stdProgramOf({ 'main.ista': 'fn one() -> Int: 1\nconst x = one()' });
    const evaluatorOf = () => ({ evaluate: answering({ form: intForm(1) }) });
    checkProgram(program, { evaluatorOf });
    expect(() => checkProgram(program, { evaluatorOf })).not.toThrow();
    expect(() =>
      checkProgram(program, { evaluatorOf: () => ({ evaluate: answering({ form: intForm(2) }) }) }),
    ).toThrow(anotherEvaluator);
  });

  it('without an evaluator is reported as needing one (5974)', () => {
    expect(reportedMessages('fn one() -> Int: 1', 'const x = one()', 'const y = x').codes).toEqual([
      5974,
    ]);
  });
});

describe("a call's failure", () => {
  it.each([
    [5970, { kind: 'panicked', message: 'not yet', trace: 'at f' }],
    [5971, { kind: 'refused', capability: 'clock', trace: '' }],
    [5972, { kind: 'outOfFuel', trace: '' }],
    [5973, { kind: 'unconvertible', what: 'a lambda the call made' }],
  ] as const)(
    'is reported at the call (%i), the constants reading it reporting nothing',
    (code, failure) => {
      const { codes, constantValue } = checkedWithEvaluator(
        ['fn f() -> Int: 1', 'const x = f()', 'const y = [x]', 'fn g() -> Int: x'].join('\n'),
        answering({ failure }),
      );
      expect(codes).toEqual([code]);
      expect([constantValue('x'), constantValue('y')]).toEqual([undefined, undefined]);
    },
  );

  it("names the panic's message and trace", () => {
    const { messages } = checkedWithEvaluator(
      ['fn f() -> Int: 1', 'const x = f()'].join('\n'),
      answering({ failure: { kind: 'panicked', message: 'not yet', trace: 'at f (main.ista:1)' } }),
    );
    expect(messages).toEqual([
      'This call panicked while the build computed the constant: not yet\nat f (main.ista:1)',
    ]);
  });
});
