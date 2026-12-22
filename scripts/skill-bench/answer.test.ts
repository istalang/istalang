/**
 * Reading a model's answer: its files however it dresses them, a reference asked for, and every path an
 * answer may not write.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { answerOf } from './answer.ts';

const fenced = (path: string, text: string, fence = '```') =>
  `FILE: ${path}\n${fence}ista\n${text}${fence}`;

describe('answerOf', () => {
  it('reads every file, whatever is said around them', () => {
    const reply = `Here they are.\n\n${fenced('a.ista', 'fn a(): 1\n')}\n\nAnd\n\n${fenced('b/c.ista', 'fn c(): `x`\n')}\nDone.`;
    expect(answerOf(reply)).toEqual({
      kind: 'files',
      files: new Map([
        ['a.ista', 'fn a(): 1\n'],
        ['b/c.ista', 'fn c(): `x`\n'],
      ]),
    });
  });

  it('keeps a fence inside a file written in a longer one', () => {
    const text = '"""\n```ista\n1\n```\n"""\nfn a(): 1\n';
    expect(answerOf(fenced('a.ista', text, '````'))).toEqual({
      kind: 'files',
      files: new Map([['a.ista', text]]),
    });
  });

  it('reads any text back as it was written', () => {
    const lines = fc.array(fc.string({ unit: 'grapheme' }), { maxLength: 6 });
    fc.assert(
      fc.property(lines, (each) => {
        const text = `${each.join('\n')}\n`.replaceAll('\r', '').replaceAll('`', "'");
        expect(answerOf(fenced('a.ista', text))).toEqual({
          kind: 'files',
          files: new Map([['a.ista', text]]),
        });
      }),
    );
  });

  it('reads a reference asked for', () => {
    expect(answerOf('READ references/std.md')).toEqual({
      kind: 'read',
      reference: 'references/std.md',
    });
  });

  it('refuses an answer without a file', () => {
    expect(answerOf('```ista\nfn a(): 1\n```').kind).toBe('refused');
  });

  it.each([
    '../a.ista',
    'b/../../a.ista',
    '/etc/a.ista',
    '.git/a.ista',
    'a.ts',
    'package.ista',
    'package-lock.ista',
    'hidden/a.test.ista',
  ])('refuses to write %s, and the files beside it', (path) => {
    const reply = `${fenced('a.ista', 'fn a(): 1\n')}\n${fenced(path, 'fn b(): 1\n')}`;
    expect(answerOf(reply).kind).toBe('refused');
  });
});
