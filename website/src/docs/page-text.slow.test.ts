/** A page's text as its readers get it: refused when an example is wrong, and complete when none is. */

import { describe, expect, it } from 'vitest';
import { readerText } from './page-text.ts';

const programs: Readonly<Record<string, string>> = {
  'app/main.ista':
    '# About it.\n# part: answer\nfn answer(): 42\n# end\n\nfn other():\n  # part: inner\n  if true:\n    answer()\n  # end\n',
};

const nested =
  '# part: outer\n# part: inner\nfn f(): 1\n# end\nfn g(): 2\n# end\n# part: open\nfn h(): 3\n';

const read = (written: string, setup?: string) =>
  readerText(written, {
    page: 'page.md',
    ...(setup === undefined ? {} : { setup }),
    readProgram: (file) => (file === 'app/nested.ista' ? nested : (programs[file] ?? '')),
  });

const misspelled = /^page\.md:4: error \d+: .*limt/u;

const fence = (words: string, code: string) => `\`\`\`${words}\n${code}\n\`\`\``;

describe('an example', () => {
  it('stays as written when it checks, on the setup of its page', () => {
    const page = `Before.\n\n${fence('ista statements', 'const a = limit()')}\n\nAfter.`;
    expect(read(page, 'fn limit(): 3\n')).toBe(page);
  });

  it('stops the build when it does not check, named by its line', () => {
    const page = `One.\n\n${fence('ista statements', 'const a = limt()')}`;
    expect(() => read(page, 'fn limit(): 3\n')).toThrow(misspelled);
  });

  it.each([
    ['a note', `:::caution[Watch out]\n${fence('ista statements', 'limt()')}\n:::`],
    ['a list', '- One:\n\n  ```ista statements\n  limt()\n  ```'],
    ['tildes', '~~~ista statements\nlimt()\n~~~'],
  ])('is checked inside %s too', (_, page) => {
    expect(() => read(page)).toThrow('limt');
  });

  it('stops the build when it should be refused and is not', () => {
    expect(() => read(fence('ista error 4000', 'fn f(): 1'))).toThrow('error 4000');
  });

  it('is followed by what the compiler says, when it is there to be refused', () => {
    const refused = fence('ista statements error 4000', 'const a = 1\nmissing');
    const report =
      "example.ista:2:1: error 4000: 'missing' is not declared.\n 2 | missing\n   | ^^^^^^^";
    expect(read(`${refused}\n\nAfter.`)).toBe(
      `${refused}\n\n${fence('text wrap title="ista check"', report)}\n\nAfter.`,
    );
  });
});

describe('a quoted program', () => {
  it('is the part named, without the indentation it shares', () => {
    expect(read('::program{file="app/main.ista" part="answer"}')).toBe(
      fence('ista title="main.ista"', 'fn answer(): 42'),
    );
    expect(read('::program{file="app/main.ista" part="inner"}')).toBe(
      fence('ista title="main.ista"', 'if true:\n  answer()'),
    );
  });

  it('may hold other parts, whose marks it leaves out', () => {
    expect(read('::program{file="app/nested.ista" part="outer"}')).toBe(
      fence('ista title="nested.ista"', 'fn f(): 1\nfn g(): 2'),
    );
  });

  it('stops the build when it has no end', () => {
    expect(() => read('::program{file="app/nested.ista" part="open"}')).toThrow('no end');
  });

  it('is the whole file without its marks, when no part is named', () => {
    expect(read('::program{file="app/main.ista"}')).toBe(
      fence(
        'ista title="main.ista"',
        '# About it.\nfn answer(): 42\n\nfn other():\n  if true:\n    answer()',
      ),
    );
  });

  it('stops the build when its part does not exist, or it is misspelled', () => {
    expect(() => read('::program{file="app/main.ista" part="nope"}')).toThrow("'nope'");
    expect(() => read('::program{path="app/main.ista"}')).toThrow('page.md: write ::program');
  });
});
