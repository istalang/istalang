/**
 * The fenced code examples of the spec's chapters (docs/spec/) and docs/guide.md, read when tests load
 * by the reader every document's examples go through (src/documentation/).
 *
 * The spec and guide are the only homes of their examples. Tests derive them on every run instead
 * of keeping copies, which would drift with the next doc edit.
 *
 * Some examples use `…` to mark omitted code, so they aren't valid source as written. `elided` is
 * derived from the text, never kept in a hand-maintained list, so a new elided example needs no
 * test change. Others use `...` the same way, which only parsing tells apart from a spread;
 * `isPlaceholder` recognizes the text such a placeholder leaves in a diagnostic. Only these documents
 * may show code nothing checks: every other document's examples are checked (documents.ts), and
 * those have no goldens, which are keyed by heading and place, so every edit of prose would move them.
 */

import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Example } from '../src/documentation/examples.ts';
import { examplesOf } from '../src/documentation/index.ts';

const repositoryRoot = new URL('../', import.meta.url);

/** The spec's folder, one folder per chapter and one file per section, relative to the repository's root. */
const specFolder = 'docs/spec/';

/** Whether `document` is one of the spec's chapters, rather than the guide. */
export function isSpecDocument(document: string): boolean {
  return document.startsWith(specFolder);
}

/** The documents holding examples in the repository at `root`, the spec's in reading order. */
export function specDocumentsIn(root: string): readonly string[] {
  return [`${specFolder}**/*.md`, 'docs/guide.md'].flatMap((pattern) =>
    globSync(pattern, { cwd: root }).sort(),
  );
}

/** The documents holding examples, relative to the repository's root. */
export const documentPaths = specDocumentsIn(fileURLToPath(repositoryRoot));

export interface SpecExample extends Example {
  readonly document: string;
  readonly elided: boolean;
}

const elisionMark = '…';
const placeholders = ['...', '…'];

/** Whether `text` is only placeholders for omitted code, with any braces around them. */
export function isPlaceholder(text: string): boolean {
  const rest = placeholders.reduce((remaining, mark) => remaining.replaceAll(mark, ''), text);
  return rest !== text && rest.replaceAll(/[{}\s]/gu, '') === '';
}

/** The examples of `markdown`, the text of the document at `path`. */
function extractExamples(path: string, markdown: string): readonly SpecExample[] {
  return examplesOf(markdown, path).map((example) => ({
    ...example,
    document: path,
    elided: example.code.includes(elisionMark),
  }));
}

export const specExamples: readonly SpecExample[] = documentPaths.flatMap((path) =>
  extractExamples(path, readFileSync(new URL(path, repositoryRoot), 'utf8')),
);

/** The code of every spec example in `section` that `wanted` picks; throws when it picks none. */
export function specCode(
  section: string,
  wanted: (code: string) => boolean = () => true,
): string[] {
  const found = specExamples
    .filter(
      (example) =>
        isSpecDocument(example.document) && example.section === section && wanted(example.code),
    )
    .map(({ code }) => code);
  if (found.length === 0) {
    throw new Error(`No example in "${section}" is the one wanted.`);
  }
  return found;
}
