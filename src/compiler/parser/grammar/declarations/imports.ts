/**
 * Imports and re-exports (§13.1): `from 'path' import a, b as c, * as m, *`, or `export` for
 * `import`, the items in parentheses or not. `from` is a keyword only before a path at a module's
 * top level (§2.2), so the path is always a string literal; a `from` before anything else is a
 * name. The path comes first, so an editor knows the module while the names are being written.
 *
 * Parenthesized items are a bracketed list (../layout/lists.ts), so a line break separates them as
 * a `,` does (§2.1) and the list may span lines; `*` first on a line starts an item. Bare items
 * stay on the directive's line, which a line break ends, so a long one is written in parentheses.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type {
  ImportedName,
  ImportItem,
  ModuleDirective,
} from '../../../syntax/declarations/module-directives.ts';
import type { CursorKind } from '../../cursor/index.ts';
import type { Parser } from '../../parser.ts';
import { parseDelimited } from '../layout/lists.ts';
import { parseLiteral } from '../parts/literals.ts';

/** `from 'path' import …` or `from 'path' export …`, at `from`, a path following it. */
export function parseModuleDirective(parser: Parser): ModuleDirective {
  const { cursor } = parser;
  const { start } = cursor.advance().span;
  const path = parseLiteral(parser);
  if (path.kind !== 'StringLiteral') {
    return unreachable('`from` declines where no path follows it.');
  }
  const kind = parser.atWord('export') ? 'ExportDeclaration' : 'ImportDeclaration';
  if (kind === 'ExportDeclaration') {
    cursor.advance();
  } else if (parser.expect('import') === undefined) {
    // With no direction the items are no directive's: the line's recovery skips them, unreported.
    return { kind, span: parser.spanFrom(start), items: [], isParenthesized: false, path };
  }
  const { items, isParenthesized } = parseItems(parser);
  return { kind, span: parser.spanFrom(start), items, isParenthesized, path };
}

function parseItems(parser: Parser): Pick<ModuleDirective, 'items' | 'isParenthesized'> {
  const isParenthesized = parser.cursor.at('(');
  const items = isParenthesized
    ? parseDelimited(parser, '(', () => parseImportItem(parser), importItemOpeners).items
    : parseBareItems(parser);
  return { items, isParenthesized };
}

/** `*` opens an item on a new line, though `* as m` reads elsewhere as a multiplication (§2.1). */
const importItemOpeners: ReadonlySet<CursorKind> = new Set(['*']);

/** `a, * as m` on the import's line. */
function parseBareItems(parser: Parser): readonly ImportItem[] {
  const items = [parseImportItem(parser)];
  while (parser.cursor.eat(',') !== undefined) {
    items.push(parseImportItem(parser));
  }
  return items;
}

/** `*`, `* as m`, `a`, or `a as b`: every export, the namespace, or one export and its binding. */
function parseImportItem(parser: Parser): ImportItem {
  const star = parser.cursor.eat('*');
  if (star === undefined) {
    return parseImportedName(parser);
  }
  if (parser.cursor.eat('as') === undefined) {
    return { kind: 'ImportedAll', span: parser.anchor(star.span) };
  }
  const alias = parser.identifier('a namespace name');
  return { kind: 'ImportedNamespace', span: parser.spanFrom(star.span.start), alias };
}

/** `a`, or `a as b`: an export, and the name it is bound as where it is renamed. */
function parseImportedName(parser: Parser): ImportedName {
  const name = parser.identifier('a name to import');
  const alias =
    parser.cursor.eat('as') === undefined ? undefined : parser.identifier('a name to bind');
  return { kind: 'ImportedName', span: parser.spanFrom(parser.startOf(name)), name, alias };
}
