/**
 * The live docs (the spec, the documents Istalang is learned from, `docs/arch/`, `docs/reuse/`) hold no spelling or word
 * proposal 22 removed, nor does what a user reads from the toolchain (the diagnostic catalogs and
 * the editor's code, whose messages are written beside it).
 *
 * Proposal 22's grep checklist, as a test: the next edit that brings back `T is Stringable`,
 * `is struct { … }`, a bare `case struct:`, "struct constraint" or the old example trait `Shape`
 * fails here, naming the file and line, instead of waiting for a reader. Only inline code spans are
 * searched for spellings, since `x is Int` is a value test and stays, and a fenced example that
 * spells one is refused already, as the spec examples' tests parse and check each; the vocabulary
 * checks read the prose too. History (`docs/work/`, `docs/audit/`, `docs/review/`,
 * `docs/proposals/`) describes what was, so it is out of scope.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { catalogPaths } from './diagnostic-catalogs.ts';
import { documentsIn } from './documents.ts';
import { documentPaths } from './spec-examples.ts';

const root = new URL('../', import.meta.url);

/** A fence, skipped whole so its backticks never pair up as spans, or an inline span. */
const codeSpans = /```[\s\S]*?```|`(?<span>[^`\n]+)`/gu;

/** The markdown files under `folder` (relative to the repository's root, ending in `/`). */
function markdownUnder(folder: string): readonly string[] {
  return readdirSync(new URL(folder, root), { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.md'))
    .map((path) => `${folder}${path}`)
    .sort();
}

const liveDocuments = [
  ...documentPaths,
  ...documentsIn(fileURLToPath(root)),
  ...markdownUnder('docs/arch/'),
  ...markdownUnder('docs/reuse/'),
];

/** The editor's code, whose messages (a rename's refusal, a hover) a user reads. */
const editorSources = readdirSync(new URL('src/editor/', root), {
  recursive: true,
  encoding: 'utf8',
})
  .filter((path) => path.endsWith('.ts') && !path.includes('.test'))
  .map((path) => `src/editor/${path}`)
  .sort();

interface Hit {
  readonly where: string;
  readonly text: string;
}

/** Each inline code span of every live document `pattern` is found in, as `path:line`. */
function foundInCode(pattern: RegExp): readonly Hit[] {
  return liveDocuments.flatMap((path) => {
    const markdown = readFileSync(new URL(path, root), 'utf8');
    return [...markdown.matchAll(codeSpans)].flatMap(({ groups, index }) => {
      const code = groups?.span;
      return code !== undefined && pattern.test(code)
        ? [{ where: `${path}:${markdown.slice(0, index).split('\n').length}`, text: code }]
        : [];
    });
  });
}

/** Each line of `pattern` found anywhere in the live documents' text, a catalog's or the editor's. */
function foundInText(pattern: RegExp): readonly Hit[] {
  return [...liveDocuments, ...catalogPaths, ...editorSources].flatMap((path) =>
    readFileSync(new URL(path, root), 'utf8')
      .split('\n')
      .flatMap((line, index) =>
        pattern.test(line)
          ? [{ where: `${path}:${index + 1}`, text: line.trim().slice(0, 120) }]
          : [],
      ),
  );
}

const removedSpellings: readonly (readonly [string, RegExp])[] = [
  ['a binder constraint with `is` (`<T is Stringable>`)', /<[^<>]*\b[A-Z]\w*(?:\.\w+)? is\s/u],
  ['an associated type bound with `is` (`type Key is Mark`)', /\btype [A-Z]\w* is\s/u],
  ['`is struct`, the old struct constraint', /\bis struct\b/u],
  [
    'a shape entry with `is` (`[_] is C`, `title is C` in braces)',
    /\[_\] is\b|\bstruct\s*\{[^}]*\b\w+ is\b/u,
  ],
  ['a bare `case struct:`, which was "any struct" and is `case {}:`', /\bcase struct\s*:/u],
];

const removedWords: readonly (readonly [string, RegExp])[] = [
  ['"struct constraint", which §8.6 calls a shape', /struct[- ]constraint/iu],
  ['"a constraint after `is`", the removed spelling', /constraint after `is`/u],
  ['"constraint entries", which are a shape\'s entries', /constraint entries/u],
  ['the example trait `Shape`, which is `Figure`', /\btrait Shape\b/u],
];

describe('the live docs, catalogs and editor keep none of the spellings proposal 22 removed', () => {
  it.each(removedSpellings)('in code: %s', (_name, pattern) => {
    expect(foundInCode(pattern)).toEqual([]);
  });

  it.each(removedWords)('in text: %s', (_name, pattern) => {
    expect(foundInText(pattern)).toEqual([]);
  });
});
