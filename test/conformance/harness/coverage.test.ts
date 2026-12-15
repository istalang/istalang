/**
 * What the conformance tree covers only grows (docs/work/language-coverage/design.md §2): every
 * diagnostic code a catalog declares that a marker may name (a hint's no marker names) is named by
 * one somewhere in the tree, the spec's expectation under a known bug included, and every section
 * of the spec's rule chapters has a folder holding a test, unless listed with why in
 * ../uncovered-codes.ts or ../uncovered-sections.ts. A listed entry the tree now covers fails too,
 * so the lists shrink as coverage grows, never staying behind it.
 */

import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { declaredCodes } from '../../diagnostic-catalogs.ts';
import { uncoveredCodes } from '../uncovered-codes.ts';
import { uncoveredSections } from '../uncovered-sections.ts';
import { conformanceDirectory, conformanceFiles } from './tree.ts';

/** Chapters stating no rule a test holds: a summary, worked examples, and what isn't decided yet. */
const ruleless = new Set(['00-cheat-sheet', '20-examples', '21-future-work-and-open-questions']);

const specDirectory = new URL('../../../docs/spec/', import.meta.url);
const numbered = /^\d\d-/u;
const sectionFile = /^\d\d-.*\.md$/u;
const markdownExtension = /\.md$/u;
const sliceFile = /^(?<chapter>\d\d-.+)-\d+\.test\.ts$/u;

/** Every section of the spec's rule chapters, as `<chapter>/<section>`. */
const sections = readdirSync(specDirectory)
  .filter((chapter) => numbered.test(chapter) && !ruleless.has(chapter))
  .flatMap((chapter) =>
    readdirSync(new URL(`${chapter}/`, specDirectory))
      .filter((file) => sectionFile.test(file))
      .map((file) => `${chapter}/${file.replace(markdownExtension, '')}`),
  );

/** Whether the tree holds a test for `section`. */
function covers(section: string): boolean {
  const folder = `${conformanceDirectory}${section}`;
  return existsSync(folder) && readdirSync(folder).some((file) => file.endsWith('.ista'));
}

/** Every code a marker in the tree names. */
const marked = new Set(
  conformanceFiles.flatMap(({ markers: { matched, expectedBySpec } }) =>
    [...matched, ...expectedBySpec].map(({ code }) => code),
  ),
);

describe('the codes the tree covers', () => {
  const markable = declaredCodes.filter(({ severity }) => severity !== 'hint');
  const listed = new Map(uncoveredCodes);

  it('finds the codes it holds the tree to', () => {
    expect(markable.length).toBeGreaterThan(300);
  });

  it('marks every code somewhere, or lists it with why', () => {
    const missing = markable.filter(({ code }) => !(marked.has(code) || listed.has(code)));
    expect(missing.map(({ code }) => code)).toEqual([]);
  });

  it('lists only codes it doesn’t mark, each a markable one, once, with a reason', () => {
    const codes = new Set(markable.map(({ code }) => code));
    const stale = uncoveredCodes.filter(
      ([code, reason]) => marked.has(code) || !codes.has(code) || reason.trim() === '',
    );
    expect(stale).toEqual([]);
    expect(listed.size).toBe(uncoveredCodes.length);
  });
});

describe('the sections the tree covers', () => {
  const listed = new Map(uncoveredSections);

  it('finds the sections it holds the tree to', () => {
    expect(sections.length).toBeGreaterThan(50);
  });

  it('covers every section, or lists it with why', () => {
    expect(sections.filter((section) => !(covers(section) || listed.has(section)))).toEqual([]);
  });

  it('lists only sections it doesn’t cover, each the spec’s, once, with a reason', () => {
    const stale = uncoveredSections.filter(
      ([section, reason]) => covers(section) || !sections.includes(section) || reason.trim() === '',
    );
    expect(stale).toEqual([]);
    expect(listed.size).toBe(uncoveredSections.length);
  });

  it('runs every chapter holding a file, through a slice file named for it', () => {
    const sliced = new Set(
      readdirSync(conformanceDirectory).flatMap(
        (file) => sliceFile.exec(file)?.groups?.chapter ?? [],
      ),
    );
    const chapters = new Set(conformanceFiles.map(({ chapter }) => chapter));
    expect([...chapters].filter((chapter) => !sliced.has(chapter))).toEqual([]);
  });

  it('holds every file of the tree in a section of the spec', () => {
    const sectioned = new Set(sections);
    const stray = conformanceFiles.filter(
      ({ name }) => !sectioned.has(name.split('/').slice(0, 2).join('/')),
    );
    expect(stray.map(({ name }) => name)).toEqual([]);
  });
});
