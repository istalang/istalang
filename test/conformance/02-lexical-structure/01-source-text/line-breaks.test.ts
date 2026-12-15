/**
 * Line breaks (spec §2.1): `\n`, `\r\n` and a lone `\r` each end a line, so one program written
 * with any of them means the same. The tree's `.ista` files can't pin this, since a checkout and an
 * editor may normalise a file's breaks; the text is built here, from one LF program, so a
 * layout, docstring or template rule that read only `\n` fails with the break it missed.
 */

import { describe, expect, it } from 'vitest';
import { batchOf } from '../../harness/batch.ts';

const lf = [
  "import assertEq, Suite, Test, test from '/std/testing'",
  '',
  'fn grade(score: Int) -> String:',
  '  """Words for a score."""',
  '  if score > 5:',
  '    "high"',
  '  else:',
  '    "low"',
  '',
  'fn shout(name: String) -> String: `hello,',
  '  ${name}',
  '  done`',
  '',
  '@Suite{"line breaks"}',
  'fn suite() -> Array<Test>: [',
  '  test("blocks and a docstring follow the breaks", fn(): assertEq(grade(9), "high"))',
  '  test("the other branch too", fn(): assertEq(grade(1), "low"))',
  '  test("a template keeps its lines", fn(): assertEq(shout("x"), "hello,\\nx\\ndone"))',
  ']',
  '',
].join('\n');

const breaks = { lf: '\n', crlf: '\r\n', cr: '\r' } as const;

describe('a program written with one kind of line break', () => {
  it.each(Object.entries(breaks))(
    'checks clean and passes its tests with %s',
    async (_, lineBreak) => {
      const key = 'breaks.test.ista';
      const batch = batchOf({ [key]: lf.replaceAll('\n', lineBreak) });
      expect(batch.diagnostics(key).diagnostics.map(({ code }) => code)).toEqual([]);
      const reports = (await batch.tests()).get(key) ?? [];
      expect(reports.map(({ outcome }) => outcome.kind)).toEqual(['passed', 'passed', 'passed']);
    },
  );
});

describe('a diagnostic of a program with CRLF or CR breaks', () => {
  it.each([breaks.crlf, breaks.cr])('is reported at the line the break count says', (lineBreak) => {
    const text = ['const a = 1', 'const b: Int = "x"', ''].join(lineBreak);
    const key = 'bad.ista';
    const [only] = batchOf({ [key]: text }).diagnostics(key).diagnostics;
    expect(only?.code).toBe(5001);
    expect(text.slice(only?.span.start, only?.span.end)).toBe('"x"');
  });
});
