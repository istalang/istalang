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

describe('a quick fix', () => {
  it.each([
    [
      2143,
      'fn f(mut mut xs: Array<Int>) -> Array<Int>: xs\n',
      'fn f(mut xs: Array<Int>) -> Array<Int>: xs\n',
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
});
