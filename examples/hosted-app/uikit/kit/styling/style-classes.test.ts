/**
 * Every class a component writes is one the page's stylesheet knows. Tailwind drops a class it can't
 * resolve without a word (an unknown variant like `entering:`, a utility with no token behind it), so
 * a typo or a variant of a plugin the page doesn't load shows only as a missing look: no hover on a
 * menu item, no enter animation. Compiled here with the page's own stylesheet (platform/web/app.css),
 * the one place a class gets its meaning.
 *
 * A string is read as a class list when it is a `className` or when some of its words are classes,
 * so a word of prose or an attribute's name in a string is never mistaken for a class.
 */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { __unstable__loadDesignSystem as loadDesignSystem } from 'tailwindcss';
import { describe, expect, it } from 'vitest';
import { page, stylingFiles } from './styling-files.test-kit.ts';

const stylesheet = join(page, 'app.css');

const require = createRequire(import.meta.url);

/** Tailwind's stylesheets by import: its own from the package, a relative one beside its importer,
 * a font's (which holds no class) as empty. */
const loadStylesheet = (id: string, base: string) => {
  if (id === 'tailwindcss') {
    const path = require.resolve('tailwindcss/index.css');
    return Promise.resolve({ path, base: dirname(path), content: readFileSync(path, 'utf8') });
  }
  const path = id.startsWith('.') ? resolve(base, id) : '';
  return Promise.resolve({
    path,
    base: path === '' ? base : dirname(path),
    content: path === '' ? '' : readFileSync(path, 'utf8'),
  });
};

/**
 * The page's stylesheet, loaded once as Tailwind's design system, which says of each class alone what
 * CSS it makes (none for one it can't resolve). Its compiler's `build` won't do: it adds to what it
 * built before, so a class it knew earlier looks unknown later. The loader is Tailwind's unstable
 * one, which only this test leans on.
 */
const design = await loadDesignSystem(readFileSync(stylesheet, 'utf8'), {
  base: page,
  loadStylesheet,
});

/** Whether the page's stylesheet makes CSS of each of `words`. */
const knownOf = (words: readonly string[]) =>
  design.candidatesToCss([...words]).map((css) => css !== null);

const COMMENTS = /\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gmu;
const IMPORTS = /^(?:import|export)\b[^;]*;/gmu;
const CLASS_NAME = /className=(?:"(?<quoted>[^"]*)"|\{`(?<templated>[^`]*)`\})/gu;
const STRING = /(?<quote>["'`])(?<text>(?:(?!\k<quote>)[^\n\\])*)\k<quote>/gu;
const WHITESPACE = /\s+/u;
const INTERPOLATION = /\$\{[^}]*\}/gu;
const CLASS_SHAPED = /^[\w@[\]&:()/.>*,=!%#-]+$/u;

/** The words of `text` that could be a class. */
const wordsOf = (text: string) =>
  text
    .replaceAll(INTERPOLATION, ' ')
    .split(WHITESPACE)
    .filter((word) => CLASS_SHAPED.test(word));

/** A class list of a component's source: the words, and whether it is surely a class list (a
 * `className`) rather than a string some of whose words may be classes (a constant a `className`
 * interpolates). */
interface ClassList {
  readonly words: readonly string[];
  readonly surely: boolean;
}

const classLists = (source: string): readonly ClassList[] => {
  const code = source.replaceAll(COMMENTS, '').replaceAll(IMPORTS, '');
  const named = [...code.matchAll(CLASS_NAME)].map(({ groups }) => ({
    words: wordsOf(groups?.quoted ?? groups?.templated ?? ''),
    surely: true,
  }));
  const others = [...code.matchAll(STRING)].map(({ groups }) => ({
    words: wordsOf(groups?.text ?? ''),
    surely: false,
  }));
  return [...named, ...others];
};

describe("the page's stylesheet", () => {
  it('knows a class a utility stands behind, and no other', () => {
    expect(knownOf(['opacity-0', 'entering:opacity-0', 'data-entering:opacity-0'])).toEqual([
      true,
      false,
      true,
    ]);
  });

  it.each(stylingFiles)('%s writes only classes it knows', (_, path) => {
    const unknowns = classLists(readFileSync(path, 'utf8')).flatMap(({ words, surely }) => {
      const known = knownOf(words);
      return surely || known.some(Boolean) ? words.filter((_word, index) => !known[index]) : [];
    });
    expect([...new Set(unknowns)]).toEqual([]);
  });
});
