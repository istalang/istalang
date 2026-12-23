/** Which code of a document is an `ista` example, what its fence says of it, and what is refused. */

import { describe, expect, it } from 'vitest';
import { examplesOf } from './index.ts';

const page = (...lines: readonly string[]) => lines.join('\n');

/** What the one example under a fence of `words` is said to be. */
function said(words: string) {
  return examplesOf(page(`\`\`\`ista${words}`, 'x', '```')).map(({ form, error, title }) => ({
    form,
    error,
    title,
  }))[0];
}

describe('examplesOf', () => {
  it('reads each form, an error code and a title, in any order', () => {
    const none = { error: undefined, title: undefined };
    expect(said('')).toEqual({ form: 'module', ...none });
    expect(said(' statements')).toEqual({ form: 'statements', ...none });
    expect(said(' statements live')).toEqual({ form: 'statements live', ...none });
    expect(said(' fragment')).toEqual({ form: 'fragment', ...none });
    expect(said(' title="src/a b.ista"')).toEqual({
      ...none,
      form: 'module',
      title: 'src/a b.ista',
    });
    const all = { form: 'statements', error: 5607, title: 'a.ista' };
    expect(said(' error 5607 statements title="a.ista"')).toEqual(all);
    expect(said(' title="a.ista" statements error 5607')).toEqual(all);
  });

  it.each([
    ' statement',
    ' live',
    ' error',
    ' error E5607',
    ' fragment error 5607',
    ' statements statements',
    ' title=a.ista',
    ' statementslive',
    ' {1-3}',
    '{1-3}',
  ])('refuses the words of ```ista%s, naming the line', (words) => {
    expect(() => examplesOf(page('# A', `\`\`\`ista${words}`, 'x', '```'), 'a.md')).toThrow(
      'a.md:2: ',
    );
  });

  it('skips fences in other languages, whatever they hold', () => {
    const text = page(
      '# Install',
      '```sh',
      '# a comment, no heading',
      'npm i',
      '```',
      '````md',
      '```ista',
      'shown, not an example',
      '```',
      '````',
      '~~~',
      '```ista',
      '~~~',
      '```istanbul',
      '```',
      '```ista',
      'fn f(): 1',
      '```',
    );
    expect(examplesOf(text)).toMatchObject([{ section: 'Install', line: 17, code: 'fn f(): 1' }]);
  });

  it('gives where each line of an indented example starts, past the indentation it drops', () => {
    const text = page('1. Do:', '', '   ```ista', '   fn f():', '', '     1', '   ```');
    const [example] = examplesOf(text);
    expect(example?.code).toBe('fn f():\n\n  1');
    expect(example?.codeStarts.map((start) => text.slice(start).split('\n')[0])).toEqual([
      'fn f():',
      '',
      '  1',
    ]);
  });

  it.each([
    ['left open', page('```ista', 'x')],
    ['in a quote', page('> ```ista', '> x', '> ```')],
    ["after a list item's mark", page('- ```ista', '  x', '  ```')],
  ])('refuses a fence %s, rather than pass over it', (_, text) => {
    expect(() => examplesOf(text)).toThrow('document:1: ');
  });
});
