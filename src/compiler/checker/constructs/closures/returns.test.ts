/**
 * A body's inferred result (returns.ts): its tail, its `return`s and each `?` exit agree on it
 * (§12), whether a call guides the body or nothing does. A probe reads the type a value was
 * inferred as from the mismatch of assigning it to `Never`.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const helpers = [
  'fn parse(s: String) -> Result<Int, String>: if s == "": Err("empty") else: Ok(1)',
  'fn find(s: String) -> Int?: if s == "": none else: 1',
  'fn e() -> Result<Never, String>: Err("bad")',
  'fn run<T, E>(work: Fn<(), Result<T, E>>) -> Result<T, E>: work()',
  'fn runOpt<T>(work: Fn<(), T?>) -> T?: work()',
  'fn runAny<T>(work: Fn<(), T>) -> T: work()',
].join('\n');

/**
 * The type `value` is inferred as, in a function beside `helpers` and `declarations` taking
 * `s: String`, and the messages of whatever else checking reports, which a probe expects none of.
 */
function inferred(value: string, declarations = '') {
  const text = [helpers, declarations, `fn probe(s: String):\n  const y: Never = ${value}`].join(
    '\n',
  );
  const { diagnostics } = diagnosedAt(stdProgramOf({ 'main.ista': text }), 'main.ista');
  const probe = diagnostics.find((each) => checkerDiagnostics.typeMismatch.argumentsOf(each));
  return {
    type: probe && checkerDiagnostics.typeMismatch.argumentsOf(probe)?.[1],
    others: diagnostics.filter((each) => each !== probe).map(({ message }) => message),
  };
}

describe('`?` exits join an inferred result', () => {
  it.each([
    ['an optional exit makes it optional', 'pass(find(s))', 'fn pass(x: Int?): x?', 'Int?'],
    ['an exit that is the whole body', 'nothing()', 'fn nothing(): none?', 'None'],
    ['under a Result guide', 'run { Ok(parse(s)? + 1) }', '', 'Result<Int, String>'],
    ['under an optional guide', 'runOpt { find(s)? + 1 }', '', 'Int?'],
  ])('%s', (_name, value, declarations, type) => {
    expect(inferred(value, declarations)).toEqual({ type, others: [] });
  });
});

describe('producers of one generic type agree on its arguments, guided or not', () => {
  const returnsOrOk = (ok: string) => `fn f(s: String):\n  if s == "":\n    return e()\n  ${ok}`;
  it.each([
    ['a return beside a qualified Ok', 'f(s)', returnsOrOk('Result.Ok(1)'), 'Result<Int, String>'],
    [
      'a qualified Ok alone keeps its default',
      'f(s)',
      'fn f(s: String): Result.Ok(1)',
      'Result<Int, Error>',
    ],
    [
      'an exit beside a qualified Ok',
      'f(s)',
      'fn f(s: String): Result.Ok(parse(s)? + 1)',
      'Result<Int, String>',
    ],
    ['a lambda left unguided', 'runAny { Result.Ok(parse(s)? + 1) }', '', 'Result<Int, String>'],
    [
      'an optional producer beside a qualified Ok',
      'f(none, true)',
      'fn f(r: Result<Int, String>?, c: Bool):\n  if c:\n    return r\n  Result.Ok(1)',
      'Result<Int, String>?',
    ],
  ])('%s', (_name, value, declarations, type) => {
    expect(inferred(value, declarations)).toEqual({ type, others: [] });
  });
});

describe('producers of one generic type that disagree', () => {
  it.each([
    ['Result.Ok(a + b)', 'const b = count(s)?'],
    ['Ok(a + b)', 'const b = count(s)?'],
    ['Ok(a + count(s)?)', '_ = 0'],
  ])('agree as unlinked, on the first one’s argument: %s', (tail, step) => {
    const declarations = [
      'fn count(s: String) -> Result<Int, Int>: Result.Ok(1)',
      `fn g(s: String):\n  const a = parse(s)?\n  ${step}\n  ${tail}`,
    ].join('\n');
    const { type, others } = inferred('g(s)', declarations);
    expect({ type, others: others.length }).toEqual({ type: 'Result<Int, String>', others: 1 });
  });

  it('leave collection literals to agree on their own, as before', () => {
    const text = [helpers, 'fn g(s: String):\n  if s == "":\n    return [e()]\n  [Result.Ok(1)]'];
    expect(reported(text.join('\n'))).toEqual({ codes: [5001], spanTexts: ['[Result.Ok(1)]'] });
  });
});

describe('a bare variant whose enum is the one the module names with it', () => {
  const body = 'Ok(parse(s)? + 1)';
  it.each([
    ['a constant', '{ const x = Ok(1); x }', '', 'Result<Int, Error>'],
    ['a lambda’s tail', `{ const g = fn(): ${body}; g() }`, '', 'Result<Int, String>'],
    ['an unguided lambda passed', `runAny { ${body} }`, '', 'Result<Int, String>'],
    [
      'a local function',
      'h(s)',
      `fn h(s: String):\n  fn g(): ${body}\n  g()`,
      'Result<Int, String>',
    ],
    ['a function', 'g(s)', `fn g(s: String): ${body}`, 'Result<Int, String>'],
    [
      'beside optional and Result exits',
      'g(s)',
      'fn g(s: String):\n  const a = find(s)?\n  Ok(a + parse(s)?)',
      'Result<Int, String>?',
    ],
    ['a function value', '[1].map(Ok)', '', 'Array<Result<Int, Error>>'],
    [
      'a function value given type arguments',
      '[1].map(Ok<Int, String>)',
      '',
      'Array<Result<Int, String>>',
    ],
    [
      'a variant of the module’s own enum',
      '{ const c = Red; c }',
      'enum Color { Red, Green }',
      'Color',
    ],
    [
      'a call of the module’s own enum',
      '{ const v = Rejected("x"); v }',
      'enum Verdict:\n  Approved\n  Rejected(by: String)',
      'Verdict',
    ],
  ])('%s', (_name, value, declarations, type) => {
    expect(inferred(value, declarations)).toEqual({ type, others: [] });
  });

  it('is still qualified where another enum the module names has it', () => {
    const text = 'enum Health { Ok, Degraded }\nfn f(): Ok(1)';
    expect(reported(text)).toEqual({ codes: [5107], spanTexts: ['Ok'] });
  });

  it('names every enum that has it, as qualifications', () => {
    const { others } = inferred('g(s)', 'enum Health { Ok, Degraded }\nfn g(s: String): Ok(1)');
    expect(others).toHaveLength(1);
    expect(others[0]).toContain('Result.Ok');
    expect(others[0]).toContain('Health.Ok');
  });
});

/** A step of a body producing a `Result<_, String>`: an early `return`, or a `?` exit. */
type ExitStep =
  | 'returnFailure'
  | 'returnErr'
  | 'returnBareErr'
  | 'propagateParse'
  | 'propagateFailure';

/** Each step's line, the `at`th of its body. */
const lineOf = {
  returnFailure: (at) => `if s == "${at}": return e()`,
  returnErr: (at) => `if s == "${at}": return Result.Err("${at}")`,
  returnBareErr: (at) => `if s == "${at}": return Err("${at}")`,
  propagateParse: (at) => `const v${at} = parse(s)?`,
  propagateFailure: () => '_ = e()?',
} satisfies Record<ExitStep, (at: number) => string>;

/** A body of `steps`, ending in an `Ok` of every value they bound, as `fn(): { … }`'s lines. */
function bodyOf(steps: readonly ExitStep[], ok: string): string {
  const values = steps.flatMap((step, at) => (step === 'propagateParse' ? [`v${at}`] : []));
  const lines = [
    ...steps.map((step, at) => lineOf[step](at)),
    `${ok}(${[1, ...values].join(' + ')})`,
  ];
  return ['fn(): {', ...lines.map((line) => `    ${line}`), '  }'].join('\n');
}

const exitSteps = fc.constantFrom<ExitStep>(
  'returnFailure',
  'returnErr',
  'returnBareErr',
  'propagateParse',
  'propagateFailure',
);

it('infers an unguided body’s Result as a call expecting a Result<T, E> of it would', () => {
  fc.assert(
    fc.property(
      fc.array(exitSteps, { minLength: 1, maxLength: 4 }),
      fc.constantFrom('Result.Ok', 'Ok'),
      (steps, ok) => {
        const body = bodyOf(steps, ok);
        const unguided = inferred(`{ const g = ${body}; g() }`);
        expect(unguided).toEqual(inferred(`run(${body})`));
        // Every exit's error is a String, so agreeing with the guide isn't agreeing on a default.
        expect(unguided).toEqual({ type: 'Result<Int, String>', others: [] });
      },
    ),
    { numRuns: 40 },
  );
});

describe('producers of one generic type agree wherever the value is made (§10.1)', () => {
  it.each([
    ['a constant of an if', 'if s == "": Result.Ok(1) else: e()'],
    ['a constant of an if over bare variants', 'if s == "": Ok(1) else: e()'],
    ['a constant of a match', 'match s:\n    case "": Result.Ok(1)\n    case _: e()'],
  ])('%s', (_name, value) => {
    const declarations = `fn g(s: String):\n  const x = ${value}\n  x`;
    expect(inferred('g(s)', declarations)).toEqual({ type: 'Result<Int, String>', others: [] });
  });
});

describe('an exit joins only the result of the body it is in', () => {
  it.each([
    [
      'a lambda’s',
      'g(s)',
      'fn g(s: String):\n  const f = fn(): Ok(parse(s)? + 1)\n  _ = f()\n  1',
      'Int',
    ],
    ['a generic function’s', 'g(find(s))', 'fn g<T>(x: T?): x?', 'Int?'],
  ])('%s', (_name, value, declarations, type) => {
    expect(inferred(value, declarations)).toEqual({ type, others: [] });
  });
});

describe('an exit an inferred result doesn’t admit', () => {
  it('is reported at its `?` where a guide can’t take it', () => {
    const text = [helpers, 'fn g(s: String):\n  _ = run { find(s)? + 1 }'].join('\n');
    const { codes, spanTexts } = reported(text);
    expect(codes.map((code, at) => [code, spanTexts[at]])).toContainEqual([5437, 'find(s)?']);
  });

  it.each([
    ['an Err beside a value', 'fn f(x: Result<Int>, y: String):\n  _ = x?\n  y', 5404],
    [
      'an Err of another type',
      'fn count() -> Result<Int, Int>: Result.Ok(1)\nfn f(x: Result<Int, String>):\n  _ = x?\n  count()',
      5405,
    ],
  ])('is reported at its `?`: %s', (_name, text, code) => {
    expect(reported(text)).toEqual({ codes: [code], spanTexts: ['x?'] });
  });
});
