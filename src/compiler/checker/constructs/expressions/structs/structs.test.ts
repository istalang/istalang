/**
 * A `struct{…}` naming no type (structs.ts): built once what is expected of it is known, so of an
 * expected union it builds the one member its fields give, defaults filling the rest. A literal of
 * a struct with no field (5206) has its type arguments only where they are written.
 */

import { describe, expect, it } from 'vitest';
import { reportedNothing } from '../../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { mainGives } from '../../../../../stdlib/prelude/prelude.test-kit.ts';
import { reported } from '../../../check.test-kit.ts';

const declarations = 'struct S { a: Int, b: Int = 2 }';

describe('a struct{…} expected as a union', () => {
  it('builds the member its fields give', async () => {
    const text = [
      declarations,
      'fn f() -> S | Int: struct{a: 1}',
      "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): 0",
    ].join('\n');
    expect(reported(text)).toEqual(reportedNothing);
    expect(
      await mainGives(
        'Int',
        'const s: S | Int = struct{a: 1}\nmatch s:\n  case S{b}: b\n  case _: 0',
        declarations,
      ),
    ).toBe(2);
  });
});

describe('a literal of a struct with no field', () => {
  const marker =
    'struct Pair { a: Int, b: Int }\nstruct Marker<S is struct, K in keyof(S)> {}\nfn f():';
  it.each([
    ['without type arguments, its type is unknown', 'Marker{}'],
    ['with them, it is the struct they give', 'Marker<Pair, "a">{}'],
  ])('%s', (_, literal) => {
    const text = `${marker}\n  const m: Marker<Pair, "a"> | Marker<Pair, "b"> = ${literal}`;
    expect(reported(text).codes).toEqual([5206]);
  });
});

describe('a struct comprehension expected as a struct whose fields are not all known', () => {
  const comprehending = (subject: string) =>
    `fn g<S is struct { a: Int }>(n: ${subject}) -> S: struct{for k, v in ...n: [k]: v}\n`;
  it.each([
    ['over a value with no fields, reported once by its loop', 'Int', [5166]],
    ['over a struct whose keys are not the expected ones', '{ b: Int }', [5168]],
  ])('%s', (_, subject, codes) => {
    expect(reported(comprehending(subject)).codes).toEqual(codes);
  });
});
