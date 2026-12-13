/** Every fix in the table, applied, leaves its module free of the diagnostic that offered it. */
import { describe, expect, it } from 'vitest';
import { diagnoseModule } from '../../../compiler/compile.ts';
import { isProblem } from '../../../foundation/diagnostics/diagnostic.ts';
import { applyEdits } from '../../../foundation/text/edits.ts';
import { mainProgram } from '../language-service.test-kit.ts';
import { quickFixesAt } from './quick-fixes.ts';

/** The codes `text`'s diagnostics have, as `main.ista`. */
function codesOf(text: string): number[] {
  const { program, module } = mainProgram(text);
  return diagnoseModule(program, module).diagnostics.map(({ code }) => code);
}

/** The fixes offered anywhere in `text`, as `main.ista`. */
function fixesIn(text: string) {
  const { program, module } = mainProgram(text);
  return quickFixesAt(program, module, { start: 0, end: text.length });
}

const sink = 'trait Sink: confined ista fn put(self: Self)\nstruct Mine {}\n';
const keeper = 'shared struct Keeper { all: Array<Array<Int>> = [] }\n';
const each = 'fn each(rows: Array<Array<Int>>, f: fn(Array<Int>)): for r in rows: f(r)\n';

describe('a quick fix', () => {
  it.each([
    [
      2143,
      'fn f(mut mut xs: Array<Int>) -> Array<Int>: { xs.push(1); xs }\n',
      'fn f(mut xs: Array<Int>) -> Array<Int>: { xs.push(1); xs }\n',
    ],
    [2144, 'fn f(mut ...xs: Int) -> Int: 1\n', 'fn f(...xs: Int) -> Int: 1\n'],
    [2144, 'fn f(xs: mut Array<Int>) -> Int: 1\n', 'fn f(xs: Array<Int>) -> Int: 1\n'],
    [2145, 'fn f(esc xs: &Array<Int>): xs.push(1)\n', 'fn f(xs: &Array<Int>): xs.push(1)\n'],
    [5009, 'fn f() -> Int: { let x = 1; x }\n', 'fn f() -> Int: { const x = 1; x }\n'],
    [
      5009,
      'fn f() -> Int: { let (a, b) = (1, 2); a + b }\n',
      'fn f() -> Int: { const (a, b) = (1, 2); a + b }\n',
    ],
    [
      5181,
      `${keeper}${each}fn all(rows: Array<Array<Int>>, k: Keeper): each(rows, fn(r): k->all.push(r))\n`,
      `${keeper}${each}fn all(rows: Array<Array<Int>>, k: Keeper): each(rows, fn(r): k->all.push(clone(r)))\n`,
    ],
    [
      5182,
      'fn later(f: fn() -> Int) -> fn() -> Int: f\n',
      'fn later(esc f: fn() -> Int) -> fn() -> Int: f\n',
    ],
    [
      5183,
      'fn size(esc xs: Array<Int>) -> Int: xs.length()\n',
      'fn size(xs: Array<Int>) -> Int: xs.length()\n',
    ],
    [
      5184,
      `${keeper}fn keep(mut esc xs: Array<Int>, k: Keeper): k->all.push(xs)\n`,
      `${keeper}fn keep(esc xs: Array<Int>, k: Keeper): k->all.push(xs)\n`,
    ],
    [5185, 'fn f(mut n: Int) -> Int: n\n', 'fn f(n: Int) -> Int: n\n'],
    [
      5188,
      `${sink}@Doc{"puts"}\nista fn put(self: Mine): ()\nista fn made() -> any(Sink): Mine{}\n`,
      `${sink}@Doc{"puts"}\nconfined ista fn put(self: Mine): ()\nista fn made() -> any(Sink): Mine{}\n`,
    ],
    [
      5230,
      'fn f() -> Array<Int>: { const xs = [1]; let ys = xs; ys.push(2); xs }\n',
      'fn f() -> Array<Int>: { const xs = [1]; let ys = clone(xs); ys.push(2); xs }\n',
    ],
    [
      5231,
      'fn pick(xs: Array<Int>, f: Bool) -> (Array<Int>, Array<Int>):\n  if f: (xs, clone(xs)) else: (clone(xs), xs)\nfn g():\n  let (a, b) = pick([1], true)\n  a.push(2)\n  _ = b\n',
      'fn pick(xs: Array<Int>, f: Bool) -> (Array<Int>, Array<Int>):\n  if f: (xs, clone(xs)) else: (clone(xs), xs)\nfn g():\n  let (a, b) = pick([1], true)\n  a = clone(a)\n  a.push(2)\n  _ = b\n',
    ],
    [
      5232,
      'fn f(xs: Array<Int>) -> (Array<Int>, Array<Int>): (xs, xs)\n',
      'fn f(xs: Array<Int>) -> (Array<Int>, Array<Int>): (xs, clone(xs))\n',
    ],
    [
      5233,
      'fn f() -> Array<Int>: { const xs = [1]; clone(xs) }\n',
      'fn f() -> Array<Int>: { const xs = [1]; xs }\n',
    ],
    [
      5146,
      'fn f(xs: Array<Int>) -> Bool: xs.any(predicate: fn n: n == 2)\n',
      'fn f(xs: Array<Int>) -> Bool: xs.some(test: fn n: n == 2)\n',
    ],
  ])('for %i rewrites the text so the diagnostic is gone', (code, text, fixed) => {
    expect(codesOf(text)).toContain(code);
    const [fix, ...others] = fixesIn(text);
    expect(others).toEqual([]);
    if (fix?.kind !== 'edits') {
      throw new Error(`No fix for ${code}.`);
    }
    expect(applyEdits(text, fix.edits)).toBe(fixed);
    expect(codesOf(fixed)).not.toContain(code);
  });

  it('for 5180 writes esc on the parameter, or keeps a clone where it is kept', () => {
    const text = `${keeper}fn keep(xs: Array<Int>, k: Keeper): k->all.push(xs)\n`;
    expect(codesOf(text)).toContain(5180);
    const fixed = fixesIn(text).map((fix) => fix.kind === 'edits' && applyEdits(text, fix.edits));
    expect(fixed).toEqual([
      `${keeper}fn keep(esc xs: Array<Int>, k: Keeper): k->all.push(xs)\n`,
      `${keeper}fn keep(xs: Array<Int>, k: Keeper): k->all.push(clone(xs))\n`,
    ]);
    for (const fixedText of fixed) {
      expect(codesOf(fixedText as string)).not.toContain(5180);
    }
  });

  it('declares const a let written after an annotation', () => {
    const text = 'fn f() -> Int: {\n  @Doc{"x"} let x = 1\n  x\n}\n';
    const [fix] = fixesIn(text);
    expect(fix?.kind === 'edits' && applyEdits(text, fix.edits)).toBe(text.replace('let', 'const'));
  });

  it("isn't offered for a let some of whose names change", () => {
    const text = 'fn f() -> Int: { let (a, b) = (1, 2); b = 3; a + b }\n';
    expect(codesOf(text)).toContain(5009);
    expect(fixesIn(text)).toEqual([]);
  });

  it('is offered only for the diagnostics the selection touches', () => {
    const text = 'fn f() -> Int: { let x = 1; x }\nfn g() -> Int: { let y = 2; y }\n';
    const { program, module } = mainProgram(text);
    const y = text.indexOf('y =');
    const fixes = quickFixesAt(program, module, { start: y, end: y + 1 });
    expect(fixes).toHaveLength(1);
    expect(fixes[0]?.kind === 'edits' && fixes[0].edits[0]?.span.start).toBe(
      text.lastIndexOf('let'),
    );
  });
});

describe('the alias hint a fix answers', () => {
  const text = 'fn f(xs: Array<Int>) -> Bool: xs.any(predicate: fn n: n == 2)\n';

  it('is a hint on the alias name alone, so the CLI, which reports problems, leaves it out', () => {
    const { program, module } = mainProgram(text);
    const hints = diagnoseModule(program, module).diagnostics.filter(({ code }) => code === 5146);
    expect(hints.map(({ severity, span }) => [severity, text.slice(span.start, span.end)])).toEqual(
      [['hint', 'any']],
    );
    expect(hints.some(isProblem)).toBe(false);
  });

  it('is offered no fix away from the call', () => {
    const { program, module } = mainProgram(text);
    expect(quickFixesAt(program, module, { start: 0, end: 4 })).toEqual([]);
  });

  it('stays in a file with a syntax error, its fix refused', () => {
    const broken = `${text}fn g(\n`;
    const { program, module } = mainProgram(broken);
    expect(quickFixesAt(program, module, { start: 0, end: broken.length })).toEqual([
      expect.objectContaining({ kind: 'refused', title: "Use 'some' for 'any'" }),
    ]);
  });

  it('stands once at each call spelling the alias, wherever it sits, each with one fix entry', () => {
    const everywhere = `fn original(value: Int) -> Int: value
@AliasFor{"original"} fn old(item: Int) -> Int
struct Cell { n: Int = old(1) }
const top = fn(n: Int) -> Int: old(n)
fn generic<T>(x: T, xs: Array<Int>) -> Bool: xs.any(fn n: old(n) == 3) and xs.any(fn n: n > 0)
fn loops(xs: Array<Int>) -> Int: {
  let total = 0
  for x in xs: total = total + old(x)
  while total < 3: total = old(total) + 1
  total
}
fn withDefault(a: Int = old(4)) -> Int: a
fn nested(xs: Array<Array<Int>>) -> Bool: xs.any(fn row: row.any(fn n: n > 1))
fn templated(n: Int) -> String: \`a \${old(n)} b \${n}\`\n`;
    const { program, module } = mainProgram(everywhere);
    const { diagnostics } = diagnoseModule(program, module);
    expect(diagnostics.filter(isProblem)).toEqual([]);
    const hints = diagnostics.filter(({ code }) => code === 5146);
    // Every `old(` call and `.any(` method call, except the declaration `fn old(`.
    const written = [...everywhere.matchAll(/(?<!fn )\bold\(|\.any\(/gu)].map(
      (m) => (m.index ?? 0) + (m[0].startsWith('.') ? 1 : 0),
    );
    expect(written).toHaveLength(11);
    expect(hints.map(({ span }) => span.start).toSorted((a, b) => a - b)).toEqual(written);
    for (const { span } of hints) {
      const fixes = quickFixesAt(program, module, span);
      expect(fixes).toHaveLength(1);
      expect(fixes[0]?.title).toContain("Use '");
    }
  });
});
