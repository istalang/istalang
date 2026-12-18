import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { diagnosedMain } from '../../../src/compiler/checker/check.test-kit.ts';
import {
  directivesOf,
  fitOf,
  type Marked,
  markedIn,
  markersOf,
  markerText,
  optedOutModes,
  withEnding,
  withMarkers,
} from './stated.ts';
import { fileOf } from './tree.ts';

const oneLine = /^[^\n\r]*$/u;

/** What a module of `text` alone reports, as markers name it. */
function reportedBy(text: string): readonly Marked[] {
  return markedIn(diagnosedMain(text));
}

describe('markers', () => {
  it('names a diagnostic on a line above, or the line below', () => {
    const text = ['a', '  #~^ 1 `a`', 'b', '#~^ 2 `b` #~^^^ 3 `a`', '#~v 4 `c`', 'c'].join('\n');
    expect(markersOf(text).matched).toEqual([
      { code: 1, line: 0, text: 'a' },
      { code: 2, line: 2, text: 'b' },
      { code: 3, line: 0, text: 'a' },
      { code: 4, line: 5, text: 'c' },
    ]);
  });

  it('keeps the spec’s expectation apart from what it holds the toolchain to', () => {
    expect(markersOf('x\n#~^ 1 `x` #~?^ 2 `x`')).toEqual({
      matched: [{ code: 1, line: 0, text: 'x' }],
      expectedBySpec: [{ code: 2, line: 0, text: 'x' }],
    });
  });

  it('holds backticks in a text between longer runs of them', () => {
    expect(markersOf('x\n#~^ 1 `` `a` ``').matched).toEqual([{ code: 1, line: 0, text: '`a`' }]);
  });

  it('spells any one-line text so it reads back alike', () => {
    fc.assert(
      fc.property(fc.nat(9999), fc.stringMatching(oneLine), (code, text) => {
        expect(markersOf(`y\n#~^ ${markerText({ code, text })}`).matched).toEqual([
          { code, line: 0, text },
        ]);
      }),
    );
  });

  it('refuses a marker at a code line’s end, one saying no line, or a text left open', () => {
    const ownLine = 'a marker stands on its own line, saying where with ^ or v';
    expect(() => markersOf('x  #~^ 1 `x`')).toThrow(`line 1: ${ownLine}`);
    expect(() => markersOf('#~ 1 `x`')).toThrow(`line 1: ${ownLine}`);
    expect(() => markersOf('#~^ 1 `x')).toThrow("line 1: a marker's text has no closing `");
  });

  it('refuses a marker missing its code or its text, which would otherwise mark nothing', () => {
    const written = 'a marker names a code and its text in backticks: #~^ <code> `<text>`';
    expect(() => markersOf('x\n#~^ 1')).toThrow(`line 2: ${written}`);
    expect(() => markersOf('x\n#~^ `x`')).toThrow(`line 2: ${written}`);
    expect(() => markersOf('x\n#~^ 1 x')).toThrow(`line 2: ${written}`);
    expect(() => markersOf('x\ny\n#~^ 1 `y` #~^^ 2')).toThrow(`line 3: ${written}`);
    expect(markersOf('x\n#~^ 1 `#~ x`').matched).toEqual([{ code: 1, line: 0, text: '#~ x' }]);
  });
});

describe('what a module reports, held to its markers', () => {
  const text = 'fn f(a: Int, b: Int) -> Int: a + b\nfn main():\n  _ = f(a: 1, 2)\n';

  it('fits markers naming each diagnostic by code, line and text', () => {
    const reported = reportedBy(text);
    expect(reported).toEqual([{ code: 2050, line: 2, text: '2' }]);
    expect(fitOf(reported, reported)).toEqual({ unmarked: [], unmatched: [] });
  });

  it('fails a marker naming another code, and the diagnostic it leaves unmarked', () => {
    const wrong = [{ code: 2051, line: 2, text: '2' }];
    expect(fitOf(wrong, reportedBy(text))).toEqual({
      unmarked: [{ code: 2050, line: 2, text: '2' }],
      unmatched: wrong,
    });
  });

  it('fails a diagnostic no marker names', () => {
    expect(fitOf([], reportedBy(text)).unmarked).toHaveLength(1);
  });

  it('names a span running past its line by the text on its first', () => {
    const spanning = 'fn main():\n  _ = (1 +\n    true)\n';
    const marked = withMarkers(spanning, reportedBy(spanning));
    expect(markersOf(marked).matched.map((each) => each.text)).toEqual(['1 +']);
    expect(fitOf(markersOf(marked).matched, reportedBy(marked))).toEqual({
      unmarked: [],
      unmatched: [],
    });
  });
});

describe('rewriting what a file states, as -u records it', () => {
  it('writes one marker per line, each reaching up to the line it names', () => {
    const reported = [
      { code: 1, line: 0, text: 'a' },
      { code: 2, line: 0, text: 'b' },
    ];
    const marked = withMarkers('a b\nc\n', reported);
    expect(marked).toBe('a b\n#~^ 1 `a`\n#~^^ 2 `b`\nc\n');
    expect(markersOf(marked).matched).toEqual(reported);
  });

  it('rewrites markers to fit what the module reports, keeping the spec’s own', () => {
    const before = [
      'fn main():',
      '  _ = f(a: 1, 2)',
      '  #~?^ 1 `f`',
      '  #~^^ 9999 `f`',
      'fn f(a: Int, b: Int) -> Int: a',
      '',
    ].join('\n');
    const after = withMarkers(before, reportedBy(before));
    expect(after.split('\n').slice(1, 4)).toEqual([
      '  _ = f(a: 1, 2)',
      '  #~^ 2050 `2`',
      '  #~?^ 1 `f`',
    ]);
    expect(fitOf(markersOf(after).matched, reportedBy(after))).toEqual({
      unmarked: [],
      unmatched: [],
    });
  });

  it('keeps each line’s own line break, a lone CR or a CRLF, writing a marker after it', () => {
    const text = 'fn main():\r  _ = f(a: 1, 2)\r\nfn f(a: Int, b: Int) -> Int: a\r';
    const after = withMarkers(text, reportedBy(text));
    expect(after).toBe(
      'fn main():\r  _ = f(a: 1, 2)\r\n  #~^ 2050 `2`\r\nfn f(a: Int, b: Int) -> Int: a\r',
    );
    expect(fitOf(markersOf(after).matched, reportedBy(after))).toEqual({
      unmarked: [],
      unmatched: [],
    });
  });

  it('rewrites an ending directive to the ending a run showed', () => {
    const text = '#@ outcome: 1\nfn main(): 2\n';
    expect(withEnding(text, { outcome: '2' })).toBe('#@ outcome: 2\nfn main(): 2\n');
    expect(withEnding(text, { panic: 'Boom.' })).toBe('#@ panic: Boom.\nfn main(): 2\n');
    expect(withEnding(text, { unsettled: 'waiting' })).toBe(text);
  });
});

describe('a file’s directives and kind', () => {
  it('reads the run modes a file opts out of, each with its reason', () => {
    const directives = directivesOf(
      '#@ modes: -crashEveryAwait (B1: it throws)\n#@ modes: -optimizing (B2)\n',
    );
    expect([...optedOutModes(directives)]).toEqual(['crashEveryAwait', 'optimizing']);
    expect(() => optedOutModes(directivesOf('#@ modes: -optimizing\n'))).toThrow(
      '"#@ modes: -optimizing" isn\'t -<mode> (<reason>)',
    );
  });

  it('reads directives among the leading comments only', () => {
    const text = '#@ spec: §6.1\n# words\n#@ spec: §6.2\nfn main(): ()\n#@ outcome: 1\n';
    expect([...directivesOf(text)]).toEqual([['spec', ['§6.1', '§6.2']]]);
  });

  it('tells a whole program, a suite and a checked module apart by what each states', () => {
    expect(fileOf('a/b/x.ista', '#@ outcome: 1\n').kind).toBe('whole');
    expect(fileOf('a/b/x.test.ista', 'fn f(): ()\n').kind).toBe('suite');
    expect(fileOf('a/b/x.test.ista', 'fn f(): g()\n#~^ 5000 `g`\n').kind).toBe('checked');
    expect(fileOf('a/b/x.ista', 'fn f(): ()\n').kind).toBe('checked');
  });
});
