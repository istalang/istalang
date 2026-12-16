/**
 * The conformance tree (docs/work/language-coverage/design.md §1): every language-level test, as
 * `.ista` files under `test/conformance/<chapter>/<section>/`, read here once, so every phase that
 * compiles, runs, formats or edits whole programs reads the same files and a new one reaches all.
 *
 * A file's kind follows from what it states, so its name says only what it covers:
 *
 * - `whole`: a program whose `#@ outcome:` or `#@ panic:` directive states how its run ends.
 * - `suite`: a `.test.ista` module no marker of an error keeps from compiling, whose tests must
 *   pass and whose warnings its markers name.
 * - `checked`: any other module, which must report exactly the diagnostics its markers name: none
 *   for a module that checks clean, such as a helper another file imports.
 *
 * A module's key, its path in the in-memory programs tests build, drops `.ista` so its importers
 * name it, and the program ids it, as a project does; a test module is one by its file's name.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { withoutSourceExtension } from '../../../src/foundation/language/names/source-files.ts';
import { isTestModulePath } from '../../../src/foundation/language/well-known/testing.ts';
import { declaredCodes } from '../../diagnostic-catalogs.ts';
import { type Directives, directivesOf, type Markers, markersOf, optedOutModes } from './stated.ts';

/** The tree's root, from which a file's name is its path. */
export const conformanceDirectory = fileURLToPath(new URL('../', import.meta.url));

type FileKind = 'whole' | 'suite' | 'checked';

/** A file of the tree, by its path from the tree's root. */
export interface ConformanceFile {
  readonly name: string;
  readonly text: string;
  /** The spec chapter's folder it sits in. */
  readonly chapter: string;
  readonly kind: FileKind;
  readonly directives: Directives;
  readonly markers: Markers;
  /** The sweep's run modes it opts out of (`#@ modes:`), by their checks' names. */
  readonly optedOut: ReadonlySet<string>;
}

/** How a whole program's run must end, as its directive states it: its outcome or its panic. */
export type StatedEnding = { readonly outcome: string } | { readonly panic: string };

/** A program that runs, with how its run must end. */
export interface RunProgram {
  readonly name: string;
  readonly text: string;
  readonly stated: StatedEnding;
}

/** The codes no catalog declares an error: a module reporting only these still compiles. */
const warningCodes = new Set(
  declaredCodes.flatMap(({ code, severity }) => (severity === 'error' ? [] : [code])),
);

/** Every file of the tree, in path order. */
export const conformanceFiles: readonly ConformanceFile[] = readdirSync(conformanceDirectory, {
  recursive: true,
  encoding: 'utf8',
})
  .filter((name) => name.endsWith('.ista'))
  .toSorted()
  .map((name) => fileOf(name, readFileSync(`${conformanceDirectory}${name}`, 'utf8')));

/**
 * The file at `name` holding `text`, read once: its kind from what it states; throws on a marker
 * written wrongly, naming the file.
 */
export function fileOf(name: string, text: string): ConformanceFile {
  const directives = directivesOf(text);
  const chapter = chapterOf(name);
  const markers = named(name, () => markersOf(text));
  const optedOut = named(name, () => optedOutModes(directives));
  const kind = kindOf(name, directives, markers);
  return { name, text, chapter, kind, directives, markers, optedOut };
}

/** The spec chapter's folder the file `name` sits in. */
export function chapterOf(name: string): string {
  return name.split('/')[0] ?? '';
}

/** What `read` reads of the file `name`, a problem in it named by the file. */
function named<T>(name: string, read: () => T): T {
  try {
    return read();
  } catch (error) {
    throw new Error(`${name}: ${String(error)}`, { cause: error });
  }
}

function kindOf(name: string, directives: Directives, markers: Markers): FileKind {
  if (directives.has('outcome') || directives.has('panic')) {
    return 'whole';
  }
  const refused = markers.matched.some(({ code }) => !warningCodes.has(code));
  return isTestModulePath(name) && !refused ? 'suite' : 'checked';
}

/** Every module of the tree by its key, serving the imports of whatever loads one. */
export const conformanceModules: Readonly<Record<string, string>> = Object.fromEntries(
  conformanceFiles.map(({ name, text }) => [moduleKeyOf(name), text]),
);

/** The key the in-memory module of the file `name` is loaded at: its module's path (the banner). */
export function moduleKeyOf(name: string): string {
  return withoutSourceExtension(name);
}

/** `file` as a program stating how its run ends; none for a file of another kind. */
export function runProgramOf(file: ConformanceFile): RunProgram | undefined {
  const [outcome] = file.directives.get('outcome') ?? [];
  const [panic] = file.directives.get('panic') ?? [];
  if (outcome !== undefined) {
    return { name: file.name, text: file.text, stated: { outcome } };
  }
  return panic === undefined ? undefined : { name: file.name, text: file.text, stated: { panic } };
}

/** Every whole program of the tree. */
export const runPrograms: readonly RunProgram[] = conformanceFiles.flatMap(
  (file) => runProgramOf(file) ?? [],
);

/** Every checked module of the tree that marks a diagnostic. */
export const invalidPrograms: readonly ConformanceFile[] = conformanceFiles.filter(
  ({ kind, markers }) => kind === 'checked' && markers.matched.length > 0,
);
