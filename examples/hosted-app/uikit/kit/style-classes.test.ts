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

import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { compile } from 'tailwindcss';
import { describe, expect, it } from 'vitest';

const uikit = join(import.meta.dirname, '..');
const page = join(import.meta.dirname, '../../platform/web');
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

/** What the page's stylesheet makes of `classes`, alone. */
const cssOf = async (classes: readonly string[]) => {
  const compiled = await compile(readFileSync(stylesheet, 'utf8'), {
    base: page,
    loadStylesheet,
  });
  return compiled.build([...classes]);
};

const TYPESCRIPT = /\.tsx$/u;
const TEST = /\.test(?:-kit)?\.tsx?$/u;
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

const componentFiles = [uikit, page].flatMap((root) =>
  readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((path) => TYPESCRIPT.test(path) && !TEST.test(path))
    .map((path) => join(root, path)),
);

describe("the page's stylesheet", () => {
  it('drops a class no utility or variant stands behind', async () => {
    expect(await cssOf(['entering:opacity-0'])).toBe(await cssOf([]));
    expect(await cssOf(['opacity-0'])).not.toBe(await cssOf([]));
  });

  it.each(componentFiles.map((path) => [relative(uikit, path), path]))(
    '%s writes only classes it knows',
    async (_, path) => {
      const nothing = await cssOf([]);
      const lists = classLists(readFileSync(path, 'utf8'));
      const known = async (word: string) => (await cssOf([word])) !== nothing;
      const unknowns = await Promise.all(
        lists.map(async ({ words, surely }) => {
          const knowns = await Promise.all(words.map(known));
          return surely || knowns.some(Boolean)
            ? words.filter((_word, index) => !knowns[index])
            : [];
        }),
      );
      expect([...new Set(unknowns.flat())]).toEqual([]);
    },
  );
});
