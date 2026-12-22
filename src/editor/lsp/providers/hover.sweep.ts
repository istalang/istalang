/**
 * Hovers over every corpus and std module, through the protocol. Every name the identifier query
 * answers, every key the key query does, every node checking typed and every written type is shown
 * somewhere: where it is the innermost node holding the offset that has a name or a type, or, for a
 * written type, at its last name, a literal type at its literal. There, a name shows each of its
 * types (a literal type that is a key, the field it names), and any other node its own, or those
 * of the node it shows as (hover.ts `shownAs`): the `x->` of `x->f` none, being the member read's
 * link, as `.` is, and a short form's block none, its call showing. A node holding no offset (a
 * `Missing` one) has nothing to hover over.
 */

import { describe, expect, it } from 'vitest';
import { type Hover, HoverRequest, MarkupContent } from 'vscode-languageserver/node';
import { typeText } from '../../../compiler/checker/types/text/type-text.ts';
import { checkProgram } from '../../../compiler/checker/wiring/program/program-checking.ts';
import type { ModuleId } from '../../../compiler/program/module-ids.ts';
import type { Expression } from '../../../compiler/syntax/expressions/index.ts';
import type { SyntaxNode, SyntaxTree } from '../../../compiler/syntax/tree/index.ts';
import { lastName } from '../../../compiler/syntax/tree/node.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { nodesAt, nodesUnder } from '../../../compiler/syntax/tree/traversal.ts';
import type { TypeNode } from '../../../compiler/syntax/types/index.ts';
import { shownAs } from '../../language-service/hover/index.ts';
import {
  type CorpusSweep,
  programDocuments as documents,
  corpusProgram as program,
} from '../corpus-client.test-kit.ts';
import { rangeOf } from '../locations.ts';

const checker = checkProgram(program);

/** What `node` denotes: an identifier's denotations, or the field a key names (§5.2). */
function denotationsAt(module: ModuleId, node: SyntaxNode) {
  if (node.kind === 'Identifier') {
    return checker.lookup.denotationsOf(module, node);
  }
  return node.kind === 'StringLiteral' ? checker.lookup.keyDenotationsOf(module, node) : [];
}

/**
 * The types a hover over `node` must show: those of the node it shows as; undefined for a node with
 * neither a name nor a type, or that shows as none.
 */
function shownTypes(module: ModuleId, node: SyntaxNode): readonly string[] | undefined {
  const shown = shownAs(node);
  if (shown === undefined || node.span.from === node.span.to) {
    return undefined;
  }
  if (shown !== node) {
    return shownTypes(module, shown);
  }
  // A literal type that is a key shows the field it names, at its literal, never its own type.
  if (node.kind === 'LiteralType' && denotationsAt(module, node.value).length > 0) {
    return undefined;
  }
  const denotations = denotationsAt(module, node);
  if (denotations.length > 0) {
    return denotations.flatMap(({ type }) => (type === undefined ? [] : typeText(type)));
  }
  const typed =
    checker.lookup.bodyHolding(module, node)?.typeOf(node as Expression) ??
    checker.lookup.typeOfNode(module, node as TypeNode);
  return typed && [typeText(typed)];
}

/** Each node a hover shows, with the first offset it is shown at. */
function shownAt(
  tree: SyntaxTree,
  shown: (node: SyntaxNode) => readonly string[] | undefined,
): ReadonlyMap<SyntaxNode, number> {
  const offsets = new Map<SyntaxNode, number>();
  for (let offset = 0; offset < tree.source.text.length; offset += 1) {
    const node = nodesAt(tree, offset)
      .toReversed()
      .find((each) => shown(each) !== undefined);
    if (node !== undefined && !offsets.has(node)) {
      offsets.set(node, offset);
    }
  }
  return offsets;
}

/**
 * The offset `node` is shown at: its own, or, for a written type, that of the part showing it: a
 * named type's last name, a literal type's literal.
 */
function offsetShowing(
  offsets: ReadonlyMap<SyntaxNode, number>,
  node: SyntaxNode,
): number | undefined {
  const own = offsets.get(node);
  if (own !== undefined) {
    return own;
  }
  if (node.kind === 'NamedType') {
    return offsets.get(lastName(node.path));
  }
  return node.kind === 'LiteralType' ? offsets.get(node.value) : undefined;
}

function shownText(hover: Hover | null): string {
  return hover !== null && MarkupContent.is(hover.contents) ? hover.contents.value : '';
}

/** Registers the documents `slice` runs. */
export const hoverSweep: CorpusSweep = (slice, client) => {
  describe('hover over the corpus', () => {
    it.each(slice.of(documents))('$name', async ({ uri, module, tree }) => {
      const types = new Map<SyntaxNode, readonly string[] | undefined>();
      const shown = (node: SyntaxNode) => {
        if (!types.has(node)) {
          types.set(node, shownTypes(module, node));
        }
        return types.get(node);
      };
      const offsets = shownAt(tree, shown);
      const wrong = await Promise.all(
        nodesUnder(tree, tree.root).map(async (node) => {
          const texts = shown(node);
          const offset = offsetShowing(offsets, node);
          const { line, character } = rangeOf(tree.source, spanIn(tree, node.span)).start;
          if (texts === undefined) {
            return [];
          }
          if (offset === undefined) {
            return [`${line}:${character} ${node.kind} is shown nowhere`];
          }
          const position = rangeOf(tree.source, { start: offset, end: offset }).start;
          const hover = shownText(
            await client().connection.sendRequest(HoverRequest.type, {
              textDocument: { uri },
              position,
            }),
          );
          const absent = texts.filter((text) => !hover.includes(text));
          return absent.length === 0 ? [] : [`${position.line}:${position.character} ${absent}`];
        }),
      );
      expect(wrong.flat()).toEqual([]);
    });
  });
};
