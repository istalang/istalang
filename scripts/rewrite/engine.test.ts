/**
 * The engine over whole files: rewrites made where the file spells them, whole or not at all,
 * offsets past a byte order mark, and a pass that isn't its own fixed point stopped.
 */

import { describe, expect, it } from 'vitest';
import { applyEdits, insertion } from '../../src/foundation/text/edits.ts';
import { textOf } from '../../src/foundation/text/span.ts';
import { rewriteFile, rewritesOf } from './engine.ts';
import type { Pass } from './pass.ts';
import { embedIsta } from './sources/ista-file.ts';
import { embedTypeScript } from './sources/typescript/index.ts';

/** A pass renaming every `spawn` to `begin`, as long, one rewrite each. */
const renaming: Pass = ({ source, tokens }) =>
  tokens
    .filter((token) => token.kind === 'identifier' && textOf(source, token.span) === 'spawn')
    .map((token) => ({ rule: 'rename', edits: [{ span: token.span, text: 'begin' }] }));

describe('rewriteFile', () => {
  it('makes rewrites in a test file wherever its literals spell them', () => {
    const contents = [
      "compiledEncoded(['fn f():', '  spawn(g)', '  h()'].join('\\n'));",
      "run('fn main():\\n  spawn(fn(): log(\\'done\\'))');",
      'run(`await spawn(${name}).result()`);',
    ].join('\n');
    const { after, applied, refused } = rewriteFile(
      'a.test.ts',
      contents,
      embedTypeScript,
      renaming,
    );
    expect(after).toBe(
      [
        "compiledEncoded(['fn f():', '  begin(g)', '  h()'].join('\\n'));",
        "run('fn main():\\n  begin(fn(): log(\\'done\\'))');",
        'run(`await begin(${name}).result()`);',
      ].join('\n'),
    );
    expect(applied.map(({ rule }) => rule)).toEqual(['rename', 'rename', 'rename']);
    expect(refused).toEqual([]);
  });

  it('refuses a rewrite whose edit the file cannot make, and makes the others', () => {
    const contents = "run(['spawn f()', '.x()', 'spawn g().y'].join('\\n'));";
    const across = { span: { start: 8, end: 11 }, text: '' };
    const pass: Pass = (source) => [
      ...(textOf(source.source, across.span) === ')\n.'
        ? [{ rule: 'across', edits: [insertion(0, '('), across] }]
        : []),
      ...renaming(source),
    ];
    const { after, refused } = rewriteFile('a.test.ts', contents, embedTypeScript, pass);
    expect(after).toBe("run(['begin f()', '.x()', 'begin g().y'].join('\\n'));");
    expect(refused).toEqual([
      {
        rule: 'across',
        at: 5,
        line: 'spawn f()',
        reason: 'it touches a substitution, or the line break joining two strings',
      },
    ]);
  });

  it('counts the byte order mark the source text drops in its offsets', () => {
    const { after } = rewriteFile('m.ista', '\uFEFFspawn f\n', embedIsta, renaming);
    expect(after).toBe('\uFEFFbegin f\n');
  });
});

describe('rewritesOf', () => {
  it('stops a pass that would rewrite its own output again', () => {
    const growing: Pass = ({ source }) => [
      { rule: 'grow', edits: [insertion(source.text.length, 'x')] },
    ];
    expect(() => rewritesOf('m.ista', 'a', growing)).toThrow('rewrites its own output again');
  });

  it('refuses overlapping edits, which no order makes mean anything', () => {
    const edits = [
      { span: { start: 0, end: 2 }, text: 'a' },
      { span: { start: 1, end: 3 }, text: 'b' },
    ];
    expect(() => applyEdits('abcd', edits)).toThrow('overlap');
  });
});
