/**
 * Help as comments: every line a `#` comment within the width, the words in order and unbroken
 * (code spans whole), paragraphs parted by an empty `#`, a list item continued under its text.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { commented, constructorHelp } from './doc-comments.ts';

const word = fc.stringMatching(/^[a-z]{1,12}$/u);
const codeSpan = fc
  .array(word, { minLength: 1, maxLength: 4 })
  .map((words) => `\`${words.join(' ')}\``);
const paragraph = fc
  .array(fc.oneof(word, word, codeSpan), { minLength: 1, maxLength: 60 })
  .map((words) => words.join(' '));
const indent = fc.constantFrom('', '  ');

const COMMENT_MARK = /^\s*#\s?/u;
const ITEM_MARK = /^- /u;
const WORD = /(?:`[^`]*`|\S)+/gu;
const FIRST_ITEM_LINE = /^# - `key: Reactive<String> = none`: word/u;

/** The words a comment block's text holds, its `#`s and list marks left out. */
const wordsIn = (block: string) =>
  block
    .split('\n')
    .map((line) => line.replace(COMMENT_MARK, '').replace(ITEM_MARK, ''))
    .join(' ')
    .match(WORD) ?? [];

describe('commented', () => {
  it('writes every line as a comment within 100 columns, its words in order', () => {
    fc.assert(
      fc.property(fc.array(paragraph, { minLength: 1, maxLength: 3 }), indent, (texts, lead) => {
        const block = commented(texts.join('\n\n'), lead);
        for (const line of block.split('\n')) {
          expect(line.startsWith(`${lead}#`)).toBe(true);
          expect(line.length).toBeLessThanOrEqual(100);
        }
        expect(wordsIn(block)).toEqual(texts.flatMap((text) => wordsIn(text)));
      }),
    );
  });

  it('parts paragraphs by an empty comment line', () => {
    expect(commented('One.\n\nTwo.', '  ')).toBe('  # One.\n  #\n  # Two.');
  });

  it('keeps a code span on one line and continues a list item under its text', () => {
    const item = `- \`key: Reactive<String> = none\`: ${'word '.repeat(30).trim()}`;
    const lines = commented(item).split('\n');
    expect(lines[0]).toMatch(FIRST_ITEM_LINE);
    expect(lines.slice(1).every((line) => line.startsWith('#   word'))).toBe(true);
  });
});

describe('constructorHelp', () => {
  it('writes the summary, the sections, then each prop as its parameter is spelled', () => {
    const help = constructorHelp(
      {
        shows: 'A thing.',
        behaves: 'Moves.',
        use: 'Anywhere.',
        props: { a: 'Its a.', b: 'Its b.' },
      },
      [
        { key: 'b', type: 'Int' },
        { key: 'a', type: 'Bool', fallback: 'false' },
      ],
    );
    expect(help).toBe(
      [
        'A thing.',
        '**Behaves:** Moves.',
        '**Use:** Anywhere.',
        '- `b: Int`: Its b.\n- `a: Bool = false`: Its a.',
      ].join('\n\n'),
    );
  });
});

describe('commented, refusing Markdown it would break', () => {
  it.each([
    '1. First',
    'Text\n  - nested',
    '## Heading',
    '```\ncode\n```',
    '> quoted',
    '* starred',
  ])('refuses %j', (markdown) => {
    expect(() => commented(markdown)).toThrow("Markdown the comments can't lay out");
  });
});
