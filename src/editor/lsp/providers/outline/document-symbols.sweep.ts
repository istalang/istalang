import { describe, expect, it } from 'vitest';
import { type DocumentSymbol, DocumentSymbolRequest } from 'vscode-languageserver/node';
import type { Declaration } from '../../../../compiler/syntax/declarations/index.ts';
import { boundName } from '../../../../compiler/syntax/declarations/module-directives.ts';
import { targetNames } from '../../../../compiler/syntax/patterns/readings.ts';
import { type Identifier, isMissingName } from '../../../../compiler/syntax/tree/node.ts';
import { type AnchoredSpan, spanIn } from '../../../../compiler/syntax/tree/positions.ts';
import { lineMapOf } from '../../../../foundation/text/line-map.ts';
import { type CorpusSweep, corpusDocuments } from '../../corpus-client.test-kit.ts';

/** A declared name, and the names of the members declared inside it. */
interface Declared {
  readonly name: Identifier;
  readonly members: readonly Declared[];
}

const leaf = (name: Identifier): Declared => ({ name, members: [] });

/** What a declaration declares, read from its fields rather than by kind. */
function declaredBy(declaration: Declaration): readonly Declared[] {
  if (declaration.kind === 'VariableDeclaration') {
    return declaration.targets.flatMap(targetNames).map(leaf);
  }
  if (declaration.kind === 'ImportDeclaration' || declaration.kind === 'ExportDeclaration') {
    return declaration.items.flatMap((imported) => {
      switch (imported.kind) {
        case 'ImportedName':
          return [leaf(boundName(imported))];
        case 'ImportedNamespace':
          return [leaf(imported.alias)];
        default:
          return [];
      }
    });
  }
  const parts = [
    // A shape's entries are conditions, not declared fields.
    ...(declaration.kind !== 'ShapeDeclaration' && 'fields' in declaration
      ? declaration.fields
      : []),
    ...('variants' in declaration ? declaration.variants : []),
    ...('members' in declaration ? declaration.members : []),
  ];
  const members = parts.flatMap((part) => {
    switch (part.kind) {
      case 'Invalid':
        return [];
      case 'RequiredAssociatedType':
        return [leaf(part.binder.name)];
      default:
        return declaredBy(part as unknown as Declaration);
    }
  });
  return [{ name: declaration.name, members }];
}

/** Where a name stands, as a range's key. */
type KeyOf = (span: AnchoredSpan) => string;

/**
 * Each declared name with no symbol selecting it, or whose symbol isn't under its declaration's.
 */
function misplaced(
  declared: readonly Declared[],
  parent: DocumentSymbol | undefined,
  bySelection: ReadonlyMap<string, DocumentSymbol>,
  keyOf: KeyOf,
): readonly string[] {
  return declared
    .filter(({ name }) => !isMissingName(name))
    .flatMap(({ name, members }) => {
      const symbol = bySelection.get(keyOf(name.span));
      const placed =
        symbol?.name.endsWith(name.text) === true &&
        (parent === undefined || (parent.children ?? []).includes(symbol));
      return [...(placed ? [] : [name.text]), ...misplaced(members, symbol, bySelection, keyOf)];
    });
}

/** Registers the documents `slice` runs. */
export const documentSymbolsSweep: CorpusSweep = (slice, client) => {
  describe('the outline', () => {
    it.each(slice.of(corpusDocuments))(
      'lists every declaration with its members: $name',
      async ({ uri, tree }) => {
        const symbols = ((await client().connection.sendRequest(DocumentSymbolRequest.type, {
          textDocument: { uri },
        })) ?? []) as readonly DocumentSymbol[];
        const lines = lineMapOf(tree.source);
        const keyOf: KeyOf = (span) => {
          const { start, end } = spanIn(tree, span);
          const from = lines.positionAt(start);
          const to = lines.positionAt(end);
          return `${from.line}:${from.column}-${to.line}:${to.column}`;
        };
        const bySelection = new Map<string, DocumentSymbol>();
        const index = (list: readonly DocumentSymbol[]) => {
          for (const symbol of list) {
            const { start, end } = symbol.selectionRange;
            bySelection.set(
              `${start.line}:${start.character}-${end.line}:${end.character}`,
              symbol,
            );
            index(symbol.children ?? []);
          }
        };
        index(symbols);
        const declared = tree.root.items.flatMap((item) =>
          item.kind === 'Invalid' ? [] : declaredBy(item),
        );
        expect(misplaced(declared, undefined, bySelection, keyOf)).toEqual([]);
      },
    );
  });
};
