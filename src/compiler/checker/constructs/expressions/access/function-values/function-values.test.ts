/**
 * Functions named as values with type arguments written after the name (§8.1, §6.4): every way
 * of naming a function takes them, and the value is the function they instantiate, whatever types
 * they are. What each refusal reports is a corpus program
 * (`test/conformance/08-generics-and-traits/01-generics/invalid-applied-function-values.ista`), which states its positions.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { reportedNothing } from '../../../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { mainGives } from '../../../../../../stdlib/prelude/prelude.test-kit.ts';
import { lines } from '../../../../../parser/parse.test-kit.ts';
import type { TypeApplication } from '../../../../../syntax/expressions/calls/index.ts';
import { reported } from '../../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { checkedMain } from '../../../../lookup/lookup.test-kit.ts';
import { typeText } from '../../../../types/text/type-text.ts';

const declarations = [
  'struct Box<T> { item: T }',
  'fn Box.of<T>(item: T) -> Box<T>: Box{item}',
  'fn listed<T>(value: T) -> Array<T>: [value]',
].join('\n');

const lib = 'fn listed<T>(value: T) -> Array<T>: [value]\n';

/** Types to write as type arguments, each as it is written and as messages print it. */
const writtenTypes = fc.constantFrom('Int', 'String', 'Array<Bool>', '(Int, String)', 'Float?');

/** Each way of naming a function given `type`, with the function type it is the value of. */
const namings = (type: string): readonly (readonly [string, string])[] => [
  [`listed<${type}>`, `sendable fn(${type}) -> Array<${type}>`],
  [`lib.listed<${type}>`, `sendable fn(${type}) -> Array<${type}>`],
  [`Box.of<${type}>`, `sendable fn(${type}) -> Box<${type}>`],
  [`Result.Ok<${type}, String>`, `sendable fn(${type}) -> Result<${type}, String>`],
];

/** The type checking `main` gave the value `naming` makes, alone in its body. */
function valueTypeOf(naming: string): string | undefined {
  const text = `import * as lib from '/pkg/lib'\n${declarations}\nfn main():\n  const value = ${naming}\n  _ = value\n`;
  const { checker, module, first } = checkedMain(text, { lib });
  const node = first('TypeApplication') as TypeApplication;
  const type = checker.lookup.bodyHolding(module, node)?.typeOf(node);
  return type && typeText(type);
}

describe('a function named as a value with type arguments', () => {
  it('is the function they instantiate, named plainly, through a namespace, a type or an enum', () => {
    fc.assert(
      fc.property(writtenTypes, (type) => {
        for (const [naming, expected] of namings(type)) {
          expect(valueTypeOf(naming)).toBe(expected);
        }
      }),
      { numRuns: 10 },
    );
  });

  it('is a bare variant where the expected function type gives its enum', () => {
    const text =
      'fn main():\n  const ok: fn(Int) -> Result<Int, String> = Ok<Int, String>\n  _ = ok\n';
    expect(reported(text)).toEqual(reportedNothing);
  });

  it('leaves a defaulted type parameter to the expected type, then to its default', () => {
    const inferred = 'const f: fn(Int) -> Result<Int, String> = Result.Ok<Int>';
    const defaulted = 'const g: fn(Int) -> Result<Int, Error> = Result.Ok<Int>';
    expect(reported(`fn main():\n  ${inferred}\n  ${defaulted}\n  _ = f\n  _ = g\n`)).toEqual(
      reportedNothing,
    );
  });

  it("gives a generic call the type its parameter can't infer from the bare function", () => {
    const text =
      'fn d(vs: Array<Int>) -> Array<Result<Int, String>>: vs.map(Result.Ok<Int, String>)';
    expect(reported(text)).toEqual(reportedNothing);
  });

  it('leaves a defaulted type parameter to the call it is passed to', () => {
    const text = lines(
      'fn takeOk(f: fn(Int) -> Result<Int, String>) -> Int: { _ = f; 0 }',
      'fn takeErr(f: fn(String) -> Result<Int, String>) -> Int: { _ = f; 0 }',
      'fn main() -> Int:',
      '  const errors: Array<Result<Int, String>> = ["x"].map(Result.Err<Int>)',
      '  _ = errors',
      '  takeOk(Result.Ok<Int>) + takeErr(Result.Err<Int>)',
    );
    expect(reported(text)).toEqual(reportedNothing);
  });

  it('has the one type its written type arguments fix, which chooses among overloads', () => {
    const text = lines(
      'struct Box<T> { item: T }',
      'fn listed<T>(x: T) -> Array<T>: [x]',
      'fn take<T>(f: fn(T) -> Array<T>) -> Int: { _ = f; 1 }',
      'fn take<T>(f: fn(T) -> Box<T>) -> Int: { _ = f; 2 }',
      'fn main() -> Int: take(listed<Int>)',
    );
    expect(reported(text)).toEqual(reportedNothing);
  });

  it('counts its written type arguments as a call does, a function type expected or not', () => {
    const text = lines(
      'fn pair<A, B>(a: A, b: B) -> (A, B): (a, b)',
      'fn main():',
      '  const p = pair<Int>',
      '  const q: fn(Int, String) -> (Int, String) = pair<Int>',
      '  drop p',
      '  drop q',
    );
    const count = checkerDiagnostics.typeArgumentCount.code;
    expect(reported(text).codes).toEqual([count, count]);
  });

  it.each([
    ['a type parameter', 'fn f<A = Int, B>(a: A?, b: B) -> B: b'],
    ['a pack', 'fn f<A = Int, ...B>(a: A?, ...items: B) -> B: items'],
  ])('needs a function type where its written type arguments leave %s open', (_open, f) => {
    const text = lines(f, 'fn main():', '  const g = f<Int>', '  _ = g');
    expect(reported(text).codes).toEqual([checkerDiagnostics.functionValueUnchosen.code]);
  });

  it("is the function member of an expected union, as the function's bare name is", () => {
    const text = lines(
      'fn pick<T>(x: T) -> T: x',
      'fn pick<T>(x: T, y: T) -> T: y',
      'fn main():',
      '  const a: (fn(Int) -> Result<Int, String>) | Int = Ok<Int, String>',
      '  const b: (fn(Int) -> Result<Int, String>) | Int = Result.Ok<Int>',
      '  const c: (fn(Int) -> Int) | Int = pick<Int>',
      '  drop a',
      '  drop b',
      '  drop c',
    );
    expect(reported(text)).toEqual(reportedNothing);
  });

  it('instantiates a pack written as a tuple type', () => {
    const text = lines(
      'fn id<...A>(...args: A) -> A: args',
      'fn main() -> (Int, String):',
      '  const f: fn(Int, String) -> (Int, String) = id<(Int, String)>',
      '  const g = id<(Int, String)>',
      '  _ = g',
      '  f(1, "a")',
    );
    expect(reported(text)).toEqual(reportedNothing);
  });

  it('is the value an optional call calls, its type arguments the value’s, not the call’s', () => {
    const declared =
      'fn listed<T>(value: T) -> Array<T>: [value]\nfn plain(value: Int) -> Int: value';
    const applied = reported(`${declared}\nfn main():\n  _ = listed<Int>?.(1)\n`).codes;
    const bare = reported(`${declared}\nfn main():\n  _ = plain?.(1)\n`).codes;
    expect(applied).toEqual(bare);
    expect(applied).toEqual([5406]);
  });

  it('is shown on hover as the function it instantiates', () => {
    const text = `${declarations}\nfn main():\n  const value = listed<Int>\n  _ = value\n`;
    const { checker, module, named } = checkedMain(text);
    const [denotation] = checker.lookup.denotationsOf(module, named('listed', 1));
    expect(denotation?.declared.kind).toBe('function');
    expect(denotation?.type && typeText(denotation.type)).toBe('sendable fn(Int) -> Array<Int>');
  });
});

describe('a function named as a value where what it gives is still open', () => {
  const functions = [
    'fn takeResults(rs: Array<Result<Int, String>>) -> Int: rs.length()',
    'fn apply<A, B>(x: A, f: fn(A) -> B) -> B: f(x)',
    'fn take<T>(r: Result<Int, T>, t: T) -> Int: 0',
    'fn pairWith<A, B>(a: A, f: fn(A) -> B, g: fn(B) -> Int) -> Int: g(f(a))',
    'fn takeResultString(r: Result<Int, String>) -> Int: 0',
  ];

  it('infers its type parameters with the call it is passed to, as a lambda calling it does', () => {
    const uses = (value: string) => [
      `fn a(vs: Array<Int>) -> Int: takeResults(vs.map(${value}))`,
      `fn b() -> Int: take(apply(1, ${value}), "hello")`,
      `fn c() -> Int: pairWith(1, ${value}, takeResultString)`,
      `fn d(vs: Array<Int>) -> Array<Result<Int, String>>: vs.map(${value})`,
      `fn e() -> Result<Int, String>: apply(1, ${value})`,
    ];
    for (const value of ['Result.Ok', 'fn x: Result.Ok(x)']) {
      expect(reported([...functions, ...uses(value)].join('\n'))).toEqual(reportedNothing);
    }
  });

  it('runs as the function its settled parameters chose, instantiated as the scope solved it', async () => {
    const unwrapped = [
      'fn unwrapped(r: Result<Int, String>) -> Int:',
      '  match r:',
      '    case Ok(value): value',
      '    case Err(error): error.length()',
    ].join('\n');
    expect(
      await mainGives(
        'Int',
        'pairWith(42, Result.Ok, unwrapped)',
        [...functions, unwrapped].join('\n'),
      ),
    ).toBe(42);
  });
});

describe('a generic function named as a value where a function type is expected', () => {
  it("infers its type parameters from the expected result, as a call's (§8.1 rule 2)", () => {
    const source = [
      'struct Box<T: Inert> { w: Shared<T?> }',
      'fn mk<T: Inert>(data: T?) -> Box<T>: Box{w: new Shared<T?>{value: data}}',
      'fn main():',
      '  const f: fn(String?) -> Box<String?> = mk',
      '  const g: fn(String?) -> Box<String> = mk',
    ].join('\n');
    expect(reported(source).codes).toEqual([]);
  });
});

describe('a generic variant named for a generic call', () => {
  it('takes the parameter types the call gives, as a call does (§6.4)', async () => {
    const wrap = 'enum Wrap<T> { Item(value: T?) }';
    const body = 'match [1].map(Wrap.Item)[0]:\n  case Wrap.Item(value): value ?? 0';
    expect(await mainGives('Int', body, wrap)).toBe(1);
  });
});

describe('a function with a default parameter named where a pack is expected', () => {
  // Nothing gives the parameters to choose by, so it is its whole function, defaults included.
  const packed = [
    'fn dflt(a: Int, b: Int = 3) -> Int: a + b',
    'fn apply<...A, R>(f: fn(...A) -> R, ...args: A) -> R: f(...args)',
    'fn packOf<...A, R, M: Persistence = Never>(f: Fn<A, R, M>) -> Int: 0',
  ].join('\n');

  it('fills the pack with every parameter', async () => {
    expect(await mainGives('Int', 'apply(dflt, 1, 2) + packOf(dflt)', packed)).toBe(3);
  });

  it('leaves its defaults out where the other arguments settle the pack first', async () => {
    expect(await mainGives('Int', 'apply(dflt, 1)', packed)).toBe(4);
  });
});
