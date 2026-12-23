/**
 * What a compile checks and reports (compiled-by-use.ts): the code its starts use, in the program's
 * own modules as in a library's, and nothing else.
 */

import { describe, expect, it } from 'vitest';
import { isError } from '../foundation/diagnostics/diagnostic.ts';
import { stdProgramOf } from './binder/bind.test-kit.ts';
import { type BuildRequest, compileProgram, compileTests, diagnose } from './compile.ts';
import type { ProgramDiagnostics } from './module-diagnostics.ts';
import { idOf } from './program/program.test-kit.ts';
import type { Program } from './program/program.ts';

/** The texts errors stand at, by module key. */
function errorsIn(diagnostics: ProgramDiagnostics): Readonly<Record<string, readonly string[]>> {
  return Object.fromEntries(
    [...diagnostics].flatMap(([id, { source, diagnostics: each }]) => {
      const texts = each.filter(isError).map(({ span }) => source.text.slice(span.start, span.end));
      return texts.length === 0 ? [] : [[id, texts]];
    }),
  );
}

/** The errors a build of `program` reports; undefined when it builds. */
function refusedFor(program: Program, build?: BuildRequest) {
  const { kind, diagnostics } = compileProgram(program, idOf('main'), build);
  return kind === 'failed' ? errorsIn(diagnostics) : undefined;
}

const main = ['main'];

describe('a mistake in code a build never uses', () => {
  it.each([
    ['a body', 'fn unused<T>(x: T) -> Int: nope(x)'],
    [
      'a body in a function called by none but another unused',
      'fn a<T>(x: T) -> Int: b(x)\nfn b<T>(x: T) -> Int: "no"',
    ],
    ['a type', 'struct Unused { value: Missing }'],
    ['an annotation', '@nope\nstruct Unused { value: Int }'],
    ['a name', 'fn unused<T>(x: T) -> Int: missing'],
    ['an endless instantiation', 'fn endless<T>(x: T) -> Int: endless([x])'],
    ['a clash', 'fn clash<T>(x: T) -> Int: 1\nfn clash<U>(x: U) -> Int: 2'],
  ])(
    'is not reported, in %s, in a library or its own module, though a check reports it',
    (_, text) => {
      const lib = `fn used<T>(x: T) -> Int: 1\n${text}`;
      const own = 'live async fn main() -> Int: used("a")';
      for (const files of [
        { main: `from '/pkg/lib' import used\n${own}`, lib },
        { main: `${lib}\n${own}` },
      ]) {
        const program = stdProgramOf(files);
        expect(refusedFor(program, { starts: main })).toBeUndefined();
        expect(Object.keys(errorsIn(diagnose(program)))).toHaveLength(1);
      }
    },
  );

  it('is not reported in a start a build does not name', () => {
    const program = stdProgramOf({
      main: 'fn broken(x: Int) -> Int: "no"\nfn odd(x: Missing) -> Int: 1\nlive async fn main() -> Int: 1',
    });
    expect(refusedFor(program, { starts: main })).toBeUndefined();
  });
});

describe('a mistake in code a build uses', () => {
  const from = (names: string) => `from '/pkg/lib' import ${names}\n`;

  it.each([
    [
      'the body of a generic function',
      'fn used<T>(x: T) -> Int: "no"',
      `${from('used')}live async fn main() -> Int: used("a")`,
      '"no"',
    ],
    [
      'a function that one calls',
      'fn used<T>(x: T) -> Int: deep(x)\nfn deep<T>(x: T) -> Int: "no"',
      `${from('used')}live async fn main() -> Int: used("a")`,
      '"no"',
    ],
    [
      'a function given as a value',
      'fn used(x: Int) -> Int: "no"',
      `${from('used')}live async fn main() -> Array<Int>: [1].map(used)`,
      '"no"',
    ],
    [
      'a witness only an instance chooses',
      'struct Box { n: Int }\nfn toString(self: Box) -> String: 1',
      `${from('Box')}fn shown<T: Stringable>(x: T) -> String: x.toString()\nlive async fn main() -> String: shown(Box{n: 1})`,
      '1',
    ],
    [
      'a type named',
      'struct Box { n: Int = "no" }',
      `${from('Box')}live async fn main() -> Int: Box{n: 1}.n`,
      '"no"',
    ],
    [
      'a constant',
      'const used: Int = "no"',
      `${from('used')}live async fn main() -> Int: used`,
      '"no"',
    ],
    [
      'an endless instantiation',
      'fn endless<T>(x: T) -> Int: endless([x])',
      `${from('endless')}live async fn main() -> Int: endless(1)`,
      'endless([x])',
    ],
  ])('is reported where it stands, in %s', (_, lib, text, at) => {
    const errors = refusedFor(stdProgramOf({ main: text, lib }), { starts: main });
    expect(errors).toEqual({ [idOf('lib')]: [at] });
  });

  it('is reported with every other one the build uses', () => {
    const program = stdProgramOf({
      main: `${from('a, b, c')}live async fn main() -> Int: a(1) + b(1)`,
      lib: 'fn a<T>(x: T) -> Int: "a"\nfn b<T>(x: T) -> Int: "b"\nfn c<T>(x: T) -> Int: "c"',
    });
    expect(refusedFor(program, { starts: main })).toEqual({ [idOf('lib')]: ['"a"', '"b"'] });
  });

  it('is reported where it hides whether a function is a start, in a build of every start', () => {
    const text =
      'fn start(x: Missing) -> Int: 1\nconst held = nope()\nlive async fn main() -> Int: 1';
    const errors = refusedFor(stdProgramOf({ main: text }));
    expect(errors?.[idOf('main')]).toEqual(['Missing', 'nope()']);
  });

  it('is reported where it hides one from another item, whose result it gives', () => {
    const text = 'fn start(x: Int): broken(x)\nfn broken<T>(x: T): nope(x)';
    const errors = refusedFor(stdProgramOf({ main: text }));
    expect(errors).toEqual({ [idOf('main')]: ['nope(x)'] });
  });

  it('is reported where a build names the start it hides', () => {
    const program = stdProgramOf({
      main: 'fn start(x: Missing) -> Int: 1\nfn odd(x: Gone) -> Int: 1',
    });
    expect(refusedFor(program, { starts: ['start'] })).toEqual({ [idOf('main')]: ['Missing'] });
  });

  it('is a use a release build refuses only where it is used', () => {
    const text = 'fn later<T>(x: T) -> Int: todo()\nlive async fn main() -> Int: 1';
    const release = { starts: main, release: true };
    expect(refusedFor(stdProgramOf({ main: text }), release)).toBeUndefined();
    const using = text.replace('Int: 1', 'Int: later(1)');
    expect(Object.keys(refusedFor(stdProgramOf({ main: using }), release) ?? {})).toHaveLength(1);
  });
});

describe('a test build', () => {
  it('uses its test modules whole, and of the rest what they reach', () => {
    const lib = 'fn used<T>(x: T) -> Int: 1\nfn unused<T>(x: T) -> Int: "no"';
    const suite = `from '/pkg/lib' import used\nfrom '/std/testing' import assertEq, test, Suite, Test\n@Suite{"s"}\nfn suite() -> Array<Test>: [\n  test("t", fn(): assertEq(used("a"), 1))\n]`;
    const built = compileTests(stdProgramOf({ 'a.test': suite, lib }));
    expect(errorsIn(built.diagnostics)).toEqual({});
    expect(built.kind).toBe('compiled');
    const mistaken = compileTests(
      stdProgramOf({ 'a.test': `${suite}\nfn helper<T>(x: T) -> Int: "no"`, lib }),
    );
    expect(mistaken.kind).toBe('failed');
  });
});
