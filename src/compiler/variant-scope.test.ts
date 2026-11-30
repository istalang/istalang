/**
 * A bare variant name (§5.3) is a variant only of an enum the module's own program loads: through
 * its imports, however indirect, never through an unrelated module of its project. A module reports
 * in its project what it reports alone; where its program does load the enum, the expected type
 * alone is enough, with no import of the enum's name.
 */

import { describe, expect, it } from 'vitest';
import { isError } from '../foundation/diagnostics/diagnostic.ts';
import { stdEnvironment } from '../stdlib/stdlib-loader.ts';
import { diagnose } from './compile.ts';
import { type Files, idOf, programOf } from './program/program.test-kit.ts';

const colors = 'enum Color { Red, Green }\nfn paint(c: Color) -> Int: 1';

/** The error codes `main` reports in a program loading `files` from `roots`. */
function errorCodes(files: Files, roots: readonly string[]): readonly number[] {
  const program = programOf(files, { ...stdEnvironment(), roots });
  const reported = diagnose(program).get(idOf('main'))?.diagnostics ?? [];
  return reported.filter(isError).map(({ code }) => code);
}

describe('a bare variant of an enum the program loads', () => {
  it('is taken where the enum is expected, though its name is not imported', () => {
    const files = {
      main: "import paint from '/pkg/colors'\nfn f() -> Int: paint(Red)",
      colors,
    };
    expect(errorCodes(files, ['main'])).toEqual([]);
  });

  it('is taken through an enum loaded by an import of an import', () => {
    const files = {
      main: "import relay from '/pkg/mid'\nfn f() -> Int: relay(Red)",
      mid: "import Color from '/pkg/colors'\nfn relay(c: Color) -> Int: 1",
      colors,
    };
    expect(errorCodes(files, ['main'])).toEqual([]);
  });
});

describe('a bare variant of an enum only the project declares', () => {
  const uses = {
    'as a value with no enum expected': 'fn f() -> Int:\n  const x = Red\n  1',
    'in a pattern on an optional':
      'fn f(x: Int?) -> Int:\n  match x:\n    case Red: 1\n    case _: 0',
    'as an argument': 'fn g(n: Int) -> Int: n\nfn f() -> Int: g(Green)',
  };

  it.each(Object.entries(uses))('reports what it reports alone, %s', (_, body) => {
    const files = { main: body, other: colors };
    const alone = errorCodes({ main: body }, ['main']);
    expect(alone).not.toEqual([]);
    expect(errorCodes(files, ['main', 'other'])).toEqual(alone);
  });

  it('is no more taken as the project loads a module beside it', () => {
    const body = "import paint from '/pkg/colors'\nfn f() -> Int: paint(Red)";
    const files = { main: body, colors, other: 'enum Shade { Red, Blue }' };
    expect(errorCodes(files, ['main', 'other'])).toEqual(errorCodes(files, ['main']));
  });
});
