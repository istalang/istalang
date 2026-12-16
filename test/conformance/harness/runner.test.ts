/**
 * What a chapter's runner holds a batch of files to (docs/work/language-coverage/design.md §1–2),
 * through its own `fitsOf`: each file is read as the tree reads it, checked as a module of one
 * shared program, and fitted to its own markers only, so a file with a wrong marker, or a
 * diagnostic left unmarked, fails alone and by name.
 */

import { describe, expect, it } from 'vitest';
import { type Batch, batchOf } from './batch.ts';
import { fitsOf } from './chapter.ts';
import { fileOf, moduleKeyOf } from './tree.ts';

const clean = { unmarked: [], unmatched: [] };

/** How each of `texts`, files by name, fits its markers, as the chapter runner fits a batch. */
function fitsOfBatch(texts: Readonly<Record<string, string>>) {
  const files = Object.entries(texts).map(([name, text]) => fileOf(`04-types/01-x/${name}`, text));
  const modules = Object.fromEntries(files.map(({ name, text }) => [moduleKeyOf(name), text]));
  return Object.fromEntries(
    fitsOf(files, modules).map(({ name, fit }) => [name.split('/').at(-1), fit]),
  );
}

const rejected = 'fn f(a: Int, b: Int) -> Int: a + b\nfn main():\n  _ = f(a: 1, 2)\n';
const marked = `${rejected}#~^ 2050 \`2\`\n`;

describe('a batch of checked files', () => {
  it('fails the file with a wrong marker, an unmarked diagnostic or a stale marker, and only it', () => {
    const fits = fitsOfBatch({
      'right.ista': marked,
      'clean.ista': 'fn g(): ()\n',
      'wrong-code.ista': `${rejected}#~^ 2051 \`2\`\n`,
      'wrong-text.ista': `${rejected}#~^ 2050 \`1\`\n`,
      'wrong-line.ista': `${rejected}#~^^ 2050 \`2\`\n`,
      'unmarked.ista': rejected,
      'stale.ista': 'fn g(): ()\n#~^ 2050 `g`\n',
    });
    expect(fits['right.ista']).toEqual(clean);
    expect(fits['clean.ista']).toEqual(clean);
    for (const name of ['wrong-code.ista', 'wrong-text.ista', 'wrong-line.ista']) {
      expect(fits[name], name).toMatchObject({
        unmarked: [{ code: 2050, line: 2, text: '2' }],
        unmatched: [{}],
      });
    }
    expect(fits['unmarked.ista']).toMatchObject({ unmarked: [{ code: 2050 }], unmatched: [] });
    expect(fits['stale.ista']).toMatchObject({ unmarked: [], unmatched: [{ code: 2050 }] });
  });

  it('holds a known bug to what it reports today, the spec’s own expectation unmatched', () => {
    const bug = `#@ known-bug: B1\n${marked}#~?^ 2051 \`2\`\n`;
    expect(fitsOfBatch({ 'bug.ista': bug })['bug.ista']).toEqual(clean);
    const fixed = bug.replace('2050', '2052');
    expect(fitsOfBatch({ 'fixed.ista': fixed })['fixed.ista']).toMatchObject({
      unmarked: [{ code: 2050 }],
      unmatched: [{ code: 2052 }],
    });
  });

  it('keeps the line a diagnostic starts on whatever the file’s line breaks', () => {
    expect(fitsOfBatch({ 'crlf.ista': marked.replaceAll('\n', '\r\n') })['crlf.ista']).toEqual(
      clean,
    );
  });

  it('keeps the line a diagnostic starts on in a file whose line breaks are lone CRs (§2.1)', () => {
    expect(fitsOfBatch({ 'cr.ista': marked.replaceAll('\n', '\r') })['cr.ista']).toEqual(clean);
  });

  it('fails only the file whose check throws, naming it, the batch falling back to each file alone', () => {
    const files = ['fine.ista', 'crashing.ista'].map((name) =>
      fileOf(`04-types/01-x/${name}`, 'fn g(): ()\n'),
    );
    const modules = Object.fromEntries(files.map(({ name, text }) => [moduleKeyOf(name), text]));
    const real = batchOf(modules);
    const crashing = moduleKeyOf(files[1]?.name ?? '');
    const batch: Batch = {
      ...real,
      diagnostics: (key) => (key === crashing ? unreachableCrash() : real.diagnostics(key)),
    };
    const [fine, crashed] = fitsOf(files, modules, batch);
    expect(fine?.fit).toEqual(clean);
    expect(crashed?.fit).toEqual(
      expect.stringContaining("crashing.ista can't be checked: Error: crash"),
    );
  });
});

/** A toolchain crash, as a checker's broken invariant throws one. */
function unreachableCrash(): never {
  throw new Error('crash');
}
