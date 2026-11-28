/** A testing pattern's bare bindings see constants through the same scope as expressions. */

import { describe, expect, it } from 'vitest';
import { idOf, programOf } from '../program/program.test-kit.ts';
import { boundReport, entityOfName } from './bind.test-kit.ts';
import { bindProgram } from './bind.ts';

it('refuses bare constant names in testing patterns, including imports and nested patterns', () => {
  const files = {
    main: `import limit as threshold from '/pkg/lib'
const local = 1
fn f(x: (Int, Int)) -> Int:
  match x:
    case (threshold, local): local
fn g(x: Int) -> Bool: x is threshold`,
    lib: 'const limit = 2',
  };
  expect(boundReport(files).codes).toEqual([4025, 4025, 4025]);
});

it('allows qualified comparisons, explicit aliases, field shorthands and ordinary binding scopes', () => {
  const main = `import * as limits from '/pkg/lib'
const limit = 4
struct S { limit: Int }
fn f(xs: Array<Int>, s: S) -> Int:
  const (first, limit) = (0, 1)
  for limit in xs:
    if limit is limit: return limit
  match s:
    case S{limit}: limit
fn g(limit: Int) -> Int:
  match limit:
    case limits.limit: 0
    case _ as limit: limit`;
  expect(boundReport({ main, lib: 'const limit = 2' }).codes).toEqual([]);
});

it.each([
  ["import * from '/pkg/lib'\nconst limit = 1", 4022],
  ["import limit from '/pkg/lib'\nimport * from '/pkg/other'", 4022],
  ["import * from '/pkg/lib'\nimport * from '/pkg/other'", 4022],
  ["import limit from '/pkg/lib'\nimport * from '/pkg/api'", 4025],
])('uses the same visible candidates as an ordinary read in %s', (imports, code) => {
  const files = {
    main: `${imports}\nfn f(n: Int) -> Bool: n is limit`,
    lib: 'const limit = 2',
    other: 'const limit = 3',
    api: "export limit from '/pkg/lib'",
  };
  expect(boundReport(files)).toEqual({ codes: [code], spanTexts: ['limit'] });
});

it.each([
  ['fn limit() -> Int: 2', 'fn limit() -> Int: 3', []],
  ['const limit = 2', 'fn limit() -> Int: 3', [4022]],
  ['fn limit() -> Int: 2', 'const limit = 3', [4022]],
])('only refuses ambiguity involving a constant: %s and %s', (lib, other, codes) => {
  const imports = "import * from '/pkg/lib'\nimport * from '/pkg/other'\n";
  const files = { lib, other };
  const subject = `${imports}fn f(n: Int) -> Bool: n is limit`;
  expect(boundReport({ main: subject, ...files }).codes).toEqual(codes);
  const shadow = `${imports}fn f(limit: Int) -> Bool: limit is limit`;
  expect(boundReport({ main: shadow, ...files }).codes).toEqual([]);
});

it('keeps a constant pattern an error when a star import gains and loses a competing export', () => {
  const files = {
    main: "import * from '/pkg/lib'\nconst limit = 9\nfn f(n: Int) -> Bool: n is limit",
    lib: 'fn other() -> Int: 2',
  };
  let previous = programOf(files);
  for (const [lib, code] of [
    [files.lib, 4025],
    ['const limit = 2', 4022],
    [files.lib, 4025],
  ] as const) {
    const revision = { ...files, lib };
    const edited = programOf(revision, { previous });
    const diagnostics = bindProgram(edited).diagnosticsOf(idOf('main'));
    expect(diagnostics).toEqual(bindProgram(programOf(revision)).diagnosticsOf(idOf('main')));
    expect(diagnostics.map((d) => d.code)).toEqual([code]);
    expect(entityOfName(edited, 'main', 'limit', 1)).toBeUndefined();
    previous = edited;
  }
});

describe('is not', () => {
  it('refuses each name its pattern binds, which no use can see', () => {
    const main =
      'enum E { A(n: Int) }\nfn f(e: E, p: (Int, Int)) -> Bool: e is not A(n) and p is not (a, _ as b)';
    expect(boundReport({ main })).toEqual({
      codes: [4026, 4026, 4026],
      spanTexts: ['n', 'a', 'b'],
    });
  });

  it('reports a name over a constant once, as binding over the constant', () => {
    const main = 'const limit = 2\nfn f(x: Int) -> Bool: x is not limit';
    expect(boundReport({ main })).toEqual({ codes: [4025], spanTexts: ['limit'] });
  });

  it('refuses nothing in a pattern that binds nothing', () => {
    const main =
      'enum E { A(n: Int), B }\nfn f(e: E, x: Int?) -> Bool: e is not A(_) and x is not None';
    expect(boundReport({ main }).codes).toEqual([]);
  });
});
