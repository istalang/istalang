/**
 * What a compile checks and reports (compiled-by-use.ts): the code its starts use, in the program's
 * own modules as in a library's, and nothing else.
 */

import { describe, expect, it } from 'vitest';
import { isError } from '../foundation/diagnostics/diagnostic.ts';
import { testSideRunner } from '../runtime/host/side-program.test-kit.ts';
import { stdProgramOf } from './binder/bind.test-kit.ts';
import { type BuildRequest, compileProgram, diagnose } from './compile.ts';
import type { ProgramDiagnostics } from './module-diagnostics.ts';
import type { Files } from './program/program.test-kit.ts';
import { idOf } from './program/program.test-kit.ts';
import type { Program } from './program/program.ts';

/** `files` as an app loads them, its constants' calls run. */
const programOf = (files: Files) => stdProgramOf(files, undefined, undefined, testSideRunner);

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
    ['a name declared twice', 'struct Twice { a: Int }\nstruct Twice { b: Int }'],
    [
      'a name, beside a constant whose call runs the module’s code',
      'fn one() -> Int: 1\nconst held = one()\nfn unused<T>(x: T) -> Int: missing(held)',
    ],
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
        const program = programOf(files);
        expect(refusedFor(program, { starts: main })).toBeUndefined();
        expect(Object.keys(errorsIn(diagnose(program)))).toHaveLength(1);
      }
    },
  );

  it('is not reported in a start a build does not name', () => {
    const program = programOf({
      main: 'fn broken(x: Int) -> Int: "no"\nfn odd(x: Missing) -> Int: 1\nlive async fn main() -> Int: 1',
    });
    expect(refusedFor(program, { starts: main })).toBeUndefined();
  });
});

describe('a mistake in code a build uses', () => {
  const from = (names: string) => `from '/pkg/lib' import ${names}\n`;

  it('is an import naming no module, whose names nothing says the types of', () => {
    const missing = "from '/pkg/nowhere' import size\n";
    const own = 'live async fn main() -> String: ';
    for (const files of [
      { main: `${missing}${own}size(1)` },
      { main: `${missing}const held = size(1)\n${own}held` },
      { main: `${from('text')}${own}text()`, lib: `${missing}fn text() -> String: size(1)` },
      {
        main: `${from('text')}const held = text()\n${own}held`,
        lib: `${missing}fn text() -> String: size(1)`,
      },
    ]) {
      const refused = refusedFor(programOf(files), { starts: main });
      expect(Object.values(refused ?? {})).toEqual([["'/pkg/nowhere'"]]);
    }
  });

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
    const errors = refusedFor(programOf({ main: text, lib }), { starts: main });
    expect(errors).toEqual({ [idOf('lib')]: [at] });
  });

  const loop =
    'trait Loop { fn step<X>(self: Self, x: Array<X>) -> Int }\nstruct Counter { n: Int }\nfn run<L: Loop, W>(l: L, x: W) -> Int: l.step([x])';

  it.each([
    [
      'a name in what a constant’s call runs',
      'fn f<T>(x: T) -> Int: missing\nconst held = f(1)\nlive async fn main() -> Int: held',
      ['missing'],
    ],
    [
      'an escape in what a constant’s call runs',
      'fn keep(f: fn() -> Int) -> fn() -> Int: f\nfn f() -> Int: keep(fn(): 1)()\nconst held = f()\nlive async fn main() -> Int: held',
      ['f: fn() -> Int'],
    ],
    [
      'the signature of a witness it would pass over',
      'from \'/std/json\' import Json\nstruct L<T> { text: String, secret: T }\nfn toJson<T>(self: L<T>, o: Missing) -> Json: self.text\nlive async fn main() -> L<Int>: L{text: "a", secret: 1}',
      ['Missing'],
    ],
    [
      'the signature of a witness over an alias of the type',
      'from \'/std/json\' import Json\nstruct L<T> { a: T, secret: Int }\ntype M<T> = L<T>\nfn toJson<T>(self: M<T>, o: Missing) -> Json: "mine"\nlive async fn main() -> L<Int>: L{a: 1, secret: 2}',
      ['Missing'],
    ],
    [
      'the signature of a witness over any type',
      'from \'/std/json\' import Json\ntrait Named { fn name(self: Self) -> String }\nstruct L { a: Int, secret: Int }\nfn name(self: L) -> String: "l"\nfn toJson<T: Named>(self: T, o: Missing) -> Json: "mine"\nlive async fn main() -> L: L{a: 1, secret: 2}',
      ['Missing'],
    ],
    [
      'the result of a witness',
      'struct L { a: Int }\nfn toJson(self: L) -> Jsn: none\nlive async fn main() -> L: L{a: 1}',
      ['Jsn'],
    ],
    [
      'a constant declared twice',
      'const a = 1\nconst a = 2\nlive async fn main() -> Int: a',
      ['a'],
    ],
    [
      'a type declared twice',
      'struct P { a: Int }\nstruct P { b: Int }\nlive async fn main() -> Int: P{a: 1}.a',
      ['P'],
    ],
    [
      'an instantiation only a witness grows',
      `${loop}\nfn step<Y>(self: Counter, x: Y) -> Int: run(Counter{n: 0}, x)\nlive async fn main() -> Int: run(Counter{n: 2}, 1)`,
      ['run(Counter{n: 0}, x)'],
    ],
  ])('is reported, and by a check too, in %s', (_, text, at) => {
    const program = programOf({ main: text });
    expect(refusedFor(program, { starts: main })).toEqual({ [idOf('main')]: at });
    expect(errorsIn(diagnose(program))).toEqual({ [idOf('main')]: at });
  });

  it('is reported where an import and a declaration take one name', () => {
    const program = programOf({
      main: `${from('a')}fn a<T>(x: T) -> Int: 1\nlive async fn main() -> Int: a(1)`,
      lib: 'fn a<T>(x: T, y: Int = 1) -> Int: 2',
    });
    const expected = errorsIn(diagnose(program));
    expect(refusedFor(program, { starts: main })).toEqual(expected);
  });

  it.each([
    [
      'a method',
      'struct P { n: Int }\nfn d<T>(self: P, y: T) -> Int: 1',
      `${from('d, P')}fn d<T>(self: P, y: T) -> Int: 2\nlive async fn main() -> Int: P{n: 1}.d(1)`,
    ],
    [
      'a witness',
      "from '/std/json' import Json\nstruct P<T> { n: T }\nfn toJson<T>(self: P<T>) -> Json: 1",
      `from '/std/json' import Json\n${from('toJson, P')}fn toJson<T>(self: P<T>) -> Json: 2\nlive async fn main() -> P<Int>: P{n: 1}`,
    ],
  ])('is reported where an import and a declaration take the name of %s', (_, lib, text) => {
    const program = programOf({ main: text, lib });
    expect(Object.keys(errorsIn(diagnose(program)))).toEqual([idOf('main')]);
    expect(refusedFor(program, { starts: main })).toBeDefined();
  });

  it('is reported, and by a check too, where another module chooses the witness that grows', () => {
    const program = programOf({
      main: "from '/pkg/lib' import *\nstruct CB { n: Int }\nfn b<Z>(self: CB, x: Z) -> Int: viaA(self, x)\nlive async fn main() -> Int: runA(CA{n: 0}, CB{n: 1}, 1)",
      lib: 'trait A { fn a<X, M: B>(self: Self, m: M, x: Array<X>) -> Int }\ntrait B { fn b<X>(self: Self, x: X) -> Int }\nstruct CA { n: Int }\nfn a<Y, N: B>(self: CA, m: N, x: Y) -> Int: m.b(x)\nfn runA<L: A, M: B, W>(l: L, m: M, x: W) -> Int: l.a(m, [x])\nfn viaA<M: B, W>(m: M, x: W) -> Int: runA(CA{n: 0}, m, x)',
    });
    expect(refusedFor(program, { starts: main })).toBeDefined();
    expect(errorsIn(diagnose(program))).toEqual({
      [idOf('main')]: ['runA(CA{n: 0}, CB{n: 1}, 1)'],
    });
  });

  it('is a use a release refuses in what a constant’s call runs', () => {
    const text =
      'fn f(a: Bool) -> Int: if a: 1 else: todo()\nconst held = f(true)\nlive async fn main() -> Int: held';
    const errors = refusedFor(programOf({ main: text }), { starts: main, release: true });
    expect(errors).toEqual({ [idOf('main')]: ['todo()'] });
  });

  it('is reported with every other one the build uses', () => {
    const program = programOf({
      main: `${from('a, b, c')}live async fn main() -> Int: a(1) + b(1)`,
      lib: 'fn a<T>(x: T) -> Int: "a"\nfn b<T>(x: T) -> Int: "b"\nfn c<T>(x: T) -> Int: "c"',
    });
    expect(refusedFor(program, { starts: main })).toEqual({ [idOf('lib')]: ['"a"', '"b"'] });
  });

  it('is reported where it hides whether a function is a start, in a build of every start', () => {
    const text =
      'fn start(x: Missing) -> Int: 1\nconst held = nope()\nlive async fn main() -> Int: 1';
    const errors = refusedFor(programOf({ main: text }));
    expect(errors?.[idOf('main')]).toEqual(['Missing', 'nope()']);
  });

  it('is reported where it hides one from another item, whose result it gives', () => {
    const text = 'fn start(x: Int): broken(x)\nfn broken<T>(x: T): nope(x)';
    const errors = refusedFor(programOf({ main: text }));
    expect(errors).toEqual({ [idOf('main')]: ['nope(x)'] });
  });

  it('is reported where a build names the start it hides', () => {
    const program = programOf({
      main: 'fn start(x: Missing) -> Int: 1\nfn odd(x: Gone) -> Int: 1',
    });
    expect(refusedFor(program, { starts: ['start'] })).toEqual({ [idOf('main')]: ['Missing'] });
  });

  it('is a use a release build refuses only where it is used', () => {
    const text = 'fn later<T>(x: T) -> Int: todo()\nlive async fn main() -> Int: 1';
    const release = { starts: main, release: true };
    expect(refusedFor(programOf({ main: text }), release)).toBeUndefined();
    const using = text.replace('Int: 1', 'Int: later(1)');
    expect(Object.keys(refusedFor(programOf({ main: using }), release) ?? {})).toHaveLength(1);
  });
});
