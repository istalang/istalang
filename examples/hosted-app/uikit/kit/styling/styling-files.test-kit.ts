/**
 * The files that style something, for the tests holding them to the page's look (style-literals,
 * style-classes): every non-test TypeScript of the kit and of the platform's page, components and
 * the shared class tables (a control's look, a tone's colours) alike. A schema (`*.schema.ts`) is
 * none: it declares props and their help, never a look, and its prose would read as class words.
 */

import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

const uikit = join(import.meta.dirname, '../..');
export const page = join(import.meta.dirname, '../../../platform/web');

const TYPESCRIPT = /\.tsx?$/u;
const TEST = /\.test(?:-kit)?\.tsx?$/u;
const SCHEMA = /\.schema\.ts$/u;

/** Each styling file, by its path from the kit (for a test's name), with its full path. */
export const stylingFiles: readonly (readonly [string, string])[] = [uikit, page].flatMap((root) =>
  readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((path) => TYPESCRIPT.test(path) && !TEST.test(path) && !SCHEMA.test(path))
    .map((path) => [relative(uikit, join(root, path)), join(root, path)] as const),
);
