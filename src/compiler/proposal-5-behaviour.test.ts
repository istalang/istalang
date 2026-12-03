/**
 * End-to-end verification of every row in the 'What changes in behaviour' table of
 * docs/proposals/5-indented-values.md: one test per row (rows 1–30), covering indented values,
 * recursive aliases, Json as a recursive union, ',' as the one list separator, parameter patterns,
 * line breaks between bracketed list items (including the two meaning changes inside brackets),
 * parenthesized import lists and import renames, and formatter output on broken lists and imports.
 */

import { describe, expect, it } from 'vitest';
import { formatText } from '../formatter/format.ts';
import { mainGives } from '../stdlib/prelude/prelude.test-kit.ts';
import { stdProgramOf } from './binder/bind.test-kit.ts';
import { binderDiagnostics } from './binder/diagnostics.ts';
import { reported } from './checker/check.test-kit.ts';
import { checkProgram } from './checker/check.ts';
import { checkerDiagnostics } from './checker/diagnostics/index.ts';
import { sameNormalForm } from './checker/types/identity/identity.ts';
import type { Type } from './checker/types/type/index.ts';
import { parserDiagnostics } from './parser/diagnostics.ts';
import { dumpClean, lines } from './parser/parse.test-kit.ts';
import { programModule } from './program/modules.ts';
import { idOf } from './program/program.test-kit.ts';
import type { FunctionDeclaration } from './syntax/declarations/functions.ts';

/** The parameter types of the first function `source` declares, as checked. */
function parameterTypesOf(source: string): { readonly types: readonly Type[] } {
  const program = stdProgramOf({ 'main.ista': source });
  const checker = checkProgram(program);
  const fn = programModule(program, idOf('main.ista')).tree.root.items.find(
    (item): item is FunctionDeclaration => item.kind === 'FunctionDeclaration',
  );
  return { types: fn === undefined ? [] : checker.parametersOf(fn).map(({ type }) => type) };
}

describe('proposal 5 behaviour table: row by row', () => {
  it('row 1: "const c: Config =" with "retries: 3" indented below builds Config{retries: 3}', async () => {
    const decls = 'struct Config { retries: Int }';
    const body = lines('const c: Config =', '  retries: 3', 'c.retries');
    expect(await mainGives('Int', body, decls)).toBe(3);
  });

  it('row 2: "const c = Config:" with an indented block builds Config{…}', async () => {
    const decls = 'struct Config { retries: Int, region: String = "eu" }';
    const body = lines('const c = Config:', '  retries: 5', '`${c.region}:${c.retries}`');
    expect(await mainGives('String', body, decls)).toBe('eu:5');
  });

  it('row 3: "return" with an indented block returns the value built for the return type', async () => {
    const decls = lines(
      'struct Config { retries: Int, region: String }',
      'fn makeConfig() -> Config:',
      '  return',
      '    retries: 4',
      '    region: "us"',
    );
    expect(
      await mainGives('String', '`${makeConfig().region}:${makeConfig().retries}`', decls),
    ).toBe('us:4');
  });

  it('row 4: a body line "Config:" requires a loop on the same line (error 2130)', () => {
    const blockLabel = lines('fn f() -> Int:', '  Config:', '    const x = 1', '  2');
    expect(reported(blockLabel).codes).toEqual([parserDiagnostics.misplacedLabel.code]);

    const danglingLabel = lines('fn f():', '  Config:');
    expect(reported(danglingLabel).codes).toContain(parserDiagnostics.misplacedLabel.code);
  });

  it('row 5: "- 1" lines under "const xs: Array<Int> =" build [1, …]', async () => {
    const body = lines('const xs: Array<Int> =', '  - 1', '  - 2', '  - 3', 'xs');
    expect(await mainGives('Array<Int>', body)).toEqual([1, 2, 3]);
  });

  it('row 6: \'"x-id": "1"\' under a Map<String, String> field builds the entry \'"x-id": "1"\'', async () => {
    const decls = 'struct Req { headers: Map<String, String> }';
    const body = lines(
      'const r = Req:',
      '  headers:',
      '    "x-id": "1"',
      '    "x-env": "prod"',
      'r.headers["x-id"] + ":" + r.headers["x-env"]',
    );
    expect(await mainGives('String', body, decls)).toBe('1:prod');
  });

  it('row 7: "type Tree = Int | Array<Tree>" is a recursive union', async () => {
    const decls = lines(
      'type Tree = Int | Array<Tree>',
      'fn total(t: Tree) -> Int:',
      '  match t:',
      '    case Int as n: return n',
      '    case Array<Tree> as xs:',
      '      let s = 0',
      '      for x in xs:',
      '        s += total(x)',
      '      return s',
    );
    expect(await mainGives('Int', 'total([1, [2, [3, 4]]])', decls)).toBe(10);
  });

  it('row 8: "type List = { head: Int, tail: List? }" is a recursive anonymous struct', async () => {
    const decls = 'type List = { head: Int, tail: List? }';
    const body = lines(
      'const l: List =',
      '  head: 7',
      '  tail:',
      '    head: 8',
      '    tail: none',
      'l.head + (l.tail?.head ?? 0)',
    );
    expect(await mainGives('Int', body, decls)).toBe(15);
  });

  it('row 9: "type A = A | Int" is still error 5106', () => {
    expect(reported('type A = A | Int').codes).toEqual([checkerDiagnostics.aliasCycle.code]);
  });

  it('row 10: a Json literal is written ["a": 1, "b": [true, none]] without variant wrappers', async () => {
    const decls = "import * as json from '/std/json'\nimport Json from '/std/json'";
    const body = lines('const j: Json = ["a": 1, "b": [true, none]]', 'json.stringify(j)');
    expect(await mainGives('String', body, decls)).toBe('{"a":1,"b":[true,null]}');
  });

  it('row 11: "case Text{value}" on a Json is gone; "case String as value" binds the String', async () => {
    const decls = "import Json from '/std/json'";
    const oldPattern = lines(
      decls,
      'fn f(j: Json) -> String:',
      '  match j:',
      '    case Text{value}: value',
      '    case _: ""',
    );
    expect(reported(oldPattern).codes).toContain(binderDiagnostics.undeclared.code);
    const newPattern = lines(
      'const j: Json = "hello"',
      'match j:',
      '  case String as value: value',
      '  case _: ""',
    );
    expect(await mainGives('String', newPattern, decls)).toBe('hello');
  });

  it('row 12: "Json?" is "Json"', () => {
    const { types } = parameterTypesOf(
      "import Json from '/std/json'\nfn check(a: Json, b: Json?): ()",
    );
    const [plain, optional] = types;
    expect(plain !== undefined && optional !== undefined && sameNormalForm(plain, optional)).toBe(
      true,
    );
  });

  it('row 13: "[]" where "Array<Int> | Map<String, Int>" is expected builds the empty array', async () => {
    const body = lines('const x: Array<Int> | Map<String, Int> = []', 'x is Array<Int>');
    expect(await mainGives('Bool', body)).toBe(true);
  });

  it('row 14: "{ sku: String, qty: Int }", "struct R { id: Int, value: String }", "enum Color { Red, Green }" build the anonymous struct, struct and enum', async () => {
    const decls = lines(
      'type Item = { sku: String, qty: Int }',
      'struct R { id: Int, value: String }',
      'enum Color { Red, Green }',
    );
    const body = lines(
      'const item: Item = struct{sku: "p1", qty: 3}',
      'const r = R{id: 1, value: item.sku}',
      'const c = Color.Green',
      '(r.id + item.qty, r.value, c is Color)',
    );
    expect(await mainGives('(Int, String, Bool)', body, decls)).toEqual([4, 'p1', true]);
  });

  it('row 15: "{ sku: String; qty: Int }" and "enum Color { Red; Green }" are errors (";" separates only statements)', () => {
    expect(reported('type Item = { sku: String; qty: Int }').codes.length).toBeGreaterThan(0);
    expect(reported('enum Color { Red; Green }').codes.length).toBeGreaterThan(0);
  });

  it('row 16: "x = 1; y = 2" and "{ log(msg); save(msg) }" keep statements sharing a line', async () => {
    const body = lines(
      'let x = 0',
      'let y = 0',
      'x = 1; y = 2',
      'const z = { x += 10; y += 20; x + y }',
      'z',
    );
    expect(await mainGives('Int', body)).toBe(33);
  });

  it('row 17: "ps.map(fn(struct{x, y}): x + y)" takes each Point apart', async () => {
    const decls = 'struct Point { x: Int, y: Int }';
    const body = lines(
      'const ps = [Point{x: 1, y: 2}, Point{x: 10, y: 20}]',
      'ps.map(fn(struct{x, y}): x + y)',
    );
    expect(await mainGives('Array<Int>', body, decls)).toEqual([3, 30]);
  });

  it('row 18: "pairs.map(fn((a, b)): a + b)" takes each pair apart', async () => {
    const body = lines('const pairs = [(1, 2), (3, 4)]', 'pairs.map(fn((a, b)): a + b)');
    expect(await mainGives('Array<Int>', body)).toEqual([3, 7]);
  });

  it('row 19: "fn norm(Point{x, y}) -> Float" declares a function of a Point', async () => {
    const decls = lines(
      "import * as math from '/std/math'",
      'struct Point { x: Float, y: Float }',
      'fn norm(Point{x, y}) -> Float: math.sqrt(x * x + y * y)',
    );
    expect(await mainGives('Float', 'norm(Point{x: 3.0, y: 4.0})', decls)).toBe(5);
  });

  it('row 20: "fn f(Ok(value))" is still an error because the pattern can fail', () => {
    expect(reported('fn f(Ok(value): Result<Int>) -> Int: value').codes).toContain(
      checkerDiagnostics.refutableTarget.code,
    );
  });

  it('row 21: "P{" over the lines \'id: "x"\' and "qty: 2", then "}" builds two fields', async () => {
    const decls = 'struct P { id: String, qty: Int }';
    const body = lines('const p = P{', '  id: "x"', '  qty: 2', '}', '`${p.id}:${p.qty}`');
    expect(await mainGives('String', body, decls)).toBe('x:2');
  });

  it('row 22: "[" over lines "1" and "2", then "]", and "g(" over "1" and "2" build two items and two arguments', async () => {
    const decls = 'fn g(a: Int, b: Int) -> Int: a * 10 + b';
    const body = lines(
      'const xs = [',
      '  1',
      '  2',
      ']',
      'const called = g(',
      '  1',
      '  2',
      ')',
      '(xs, called)',
    );
    expect(await mainGives('(Array<Int>, Int)', body, decls)).toEqual([[1, 2], 12]);
  });

  it('row 23: "[g" with "(1)]" on the next line parses as two items, g and (1)', () => {
    expect(dumpClean('expression', lines('[g', '  (1)]'))).toBe(
      dumpClean('expression', '[g, (1)]'),
    );
  });

  it('row 24: "[a" with "-1]" on the next line parses as two items, a and -1', async () => {
    const body = lines('const a = 10', 'const xs = [a', '  -1]', 'xs');
    expect(await mainGives('Array<Int>', body)).toEqual([10, -1]);
  });

  it('row 25: "[a" with "- 1]" on the next line is still a - 1', async () => {
    const body = lines('const a = 10', 'const xs = [a', '  - 1]', 'xs');
    expect(await mainGives('Array<Int>', body)).toEqual([9]);
  });

  it('row 26: "ista fmt" on a list too long for its line prints one item per line with no ","', () => {
    const long =
      'const names = ["first-very-long-item-name", "second-very-long-item-name", "third-very-long-item-name", "fourth-very-long-item-name"]\n';
    expect(formatText(long)).toBe(
      lines(
        'const names = [',
        '  "first-very-long-item-name"',
        '  "second-very-long-item-name"',
        '  "third-very-long-item-name"',
        '  "fourth-very-long-item-name"',
        ']',
        '',
      ),
    );
  });

  it('row 27: "import (a, b) from \'x\'", or "(" over lines "a" and "b", then ") from \'x\'" imports a and b', async () => {
    const decls = lines('import (', '  Duration', '  Time', ") from '/std/time'");
    expect(await mainGives('Int', 'Duration{value: 3}.value + Time{value: 4}.value', decls)).toBe(
      7,
    );
  });

  it('row 28: "import a," with "b from \'x\'" on the next line is still an error', () => {
    expect(reported(lines('import Duration,', "  Time from '/std/time'")).codes).toContain(
      parserDiagnostics.expected.code,
    );
  });

  it('row 29: "import a as x from \'x\'" binds the export a as x', async () => {
    const decls = "import Duration as Span from '/std/time'";
    expect(await mainGives('Int', 'Span{value: 12}.value', decls)).toBe(12);
  });

  it('row 30: "ista fmt" on a bare import too long for its line formats it parenthesized, its names filling lines', () => {
    const longBare =
      "import approvePurchaseRequest, rejectPurchaseRequest, cancelPurchaseRequest, notifyPurchaseReviewers, ChargeVerdict from '/pkg/purchase/approval/workflow'\n";
    expect(formatText(longBare)).toBe(
      lines(
        'import (',
        '  approvePurchaseRequest, cancelPurchaseRequest, ChargeVerdict',
        '  notifyPurchaseReviewers, rejectPurchaseRequest',
        ") from '/pkg/purchase/approval/workflow'",
        '',
      ),
    );
  });
});
