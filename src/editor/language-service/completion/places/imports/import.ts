/**
 * An import's or a re-export's place (§13.1): `from 'path' import items`, or `export`, the items in
 * parentheses or not, an item a name, `* as alias` or `*`.
 *
 * - Inside the path, the module paths that may continue what is written (module-paths.ts).
 * - After the path, the word naming the direction: `import` or `export`.
 * - A name to import offers what the module the path names exports, less what the file already
 *   imports from it by name, whatever alias it is bound as, and the stars that direction takes:
 *   `* as` in an import, `*` in a re-export. In parentheses a name starts after `(`, a `,`, or on a
 *   line of its own, which a line break separates from the name before (§2.1).
 * - After `*` in an import, the word `as`; an alias, whether a namespace's or a renamed name's, is
 *   a new name: nothing.
 *
 * The path is written first, so the module is known wherever a name is written.
 */

import { programModule } from '../../../../../compiler/program/modules.ts';
import {
  importedNames,
  isModuleDirective,
  type ModuleDirective,
} from '../../../../../compiler/syntax/declarations/module-directives.ts';
import type { Token } from '../../../../../compiler/syntax/tokens/index.ts';
import type { Identifier } from '../../../../../compiler/syntax/tree/node.ts';
import { spanIn } from '../../../../../compiler/syntax/tree/positions.ts';
import { lineStartAt } from '../../../../../foundation/text/line-map.ts';
import { textOf } from '../../../../../foundation/text/span.ts';
import type { Candidate } from '../../candidate.ts';
import { type Cursor, writingStart } from '../../cursor.ts';
import { directiveAt, type ParsedPlace } from '../../placeholder/index.ts';
import { literalTextStart } from '../string-text.ts';
import { modulePathsAt, segmentStart } from './module-paths.ts';

type ImportPlace = Extract<ParsedPlace, { readonly kind: 'import' }>;

export function offerImport(cursor: Cursor, place: ImportPlace): readonly Candidate[] {
  const path = pathWritten(cursor, place);
  if (path !== undefined) {
    return modulePathsAt(cursor, path.text);
  }
  const at = directiveAt(cursor, place.parsed);
  if (at === undefined) {
    return [];
  }
  const { directive: statement, start } = at;
  const { before } = cursor;
  if (startsName(cursor, statement, before)) {
    return [star(statement.kind), ...importable(cursor, start, statement.kind)];
  }
  switch (before?.kind) {
    case 'string':
      return [word('import'), word('export')];
    case '*':
      return statement.kind === 'ImportDeclaration' ? [word('as')] : [];
    default:
      return [];
  }
}

/** The star a name's place offers beside the exports: a namespace, or every export re-exported. */
function star(kind: ModuleDirective['kind']): Candidate {
  return word(kind === 'ImportDeclaration' ? '* as' : '*');
}

/**
 * Where the text an accepted item replaces starts: in the path, the segment being written, since
 * paths are offered one segment at a time; elsewhere, the name being written.
 */
export function importTextStart(cursor: Cursor, place: ImportPlace): number {
  const path = pathWritten(cursor, place);
  return path === undefined ? writingStart(cursor) : path.start + segmentStart(path.text);
}

/** The import's path before the cursor, and where it starts, when the cursor is in the path. */
function pathWritten(
  cursor: Cursor,
  { parsed }: ImportPlace,
): { readonly start: number; readonly text: string } | undefined {
  const statement = parsed.chain.find(isModuleDirective);
  if (statement === undefined || parsed.chain.at(-1) !== statement.path) {
    return undefined;
  }
  const start = literalTextStart(parsed.tree, statement.path);
  return { start, text: cursor.tree.source.text.slice(start, cursor.offset) };
}

/**
 * Whether a name to import starts at the cursor: after `import`, `export` or a `,`, or, in
 * parentheses, after the `(` or on a line below the name before it.
 */
function startsName(
  cursor: Cursor,
  statement: ModuleDirective,
  before: Token | undefined,
): boolean {
  switch (before?.kind) {
    case 'import':
    case ',':
      return true;
    case '(':
      return statement.isParenthesized;
    case 'identifier':
      return (
        (statement.kind === 'ExportDeclaration' &&
          textOf(cursor.tree.source, before.span) === 'export') ||
        (statement.isParenthesized && !onCursorLine(cursor, before))
      );
    default:
      return false;
  }
}

/** Whether `token` stands on the cursor's line. */
function onCursorLine({ tree, offset }: Cursor, token: Token): boolean {
  return lineStartAt(tree.source.text, token.span.start) === lineStartAt(tree.source.text, offset);
}

function word(name: 'as' | 'import' | 'export' | '*' | '* as'): Candidate {
  return { name, subject: { kind: 'keyword' } };
}

/**
 * What the module of the import starting at `start` exports and the file doesn't import by name
 * yet, the name being written aside. The module is the one the program loaded for the checked
 * tree's import there, which starts where the placeholder's does.
 */
function importable(
  { checker, module, tree, name }: Cursor,
  start: number,
  kind: ModuleDirective['kind'],
): readonly Candidate[] {
  const { directiveTargets: imports } = programModule(checker.program, module);
  const imported = [...imports].find(([node]) => spanIn(tree, node.span).start === start)?.[1];
  if (imported === undefined) {
    return [];
  }
  const isWritten = (identifier: Identifier) =>
    spanIn(tree, identifier.span).start === name?.span.start;
  const taken = new Set(
    [...imports].flatMap(([node, from]) =>
      from === imported && node.kind === kind
        ? importedNames(node)
            .map((each) => each.name)
            .filter((each) => !isWritten(each))
            .map(({ text }) => text)
        : [],
    ),
  );
  return [...checker.bindings.exportsOf(imported)]
    .filter(([exported]) => !taken.has(exported))
    .map(
      ([exported, entity]): Candidate => ({ name: exported, subject: { kind: 'entity', entity } }),
    );
}
