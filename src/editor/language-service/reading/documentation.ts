/**
 * What documents a declaration, as hover and completion show it, as Markdown: its docstring (§2.3),
 * or, without one, the comments written right above it.
 *
 * A docstring stands alone, since it is written for those who use the declaration: a comment above
 * one that has it is a note to those who maintain it, as the std's are.
 *
 * The comments above a declaration are the block of `#` comments, each on a line of its own,
 * whose last ends on the line before the declaration's first, with no blank line in the block: a
 * comment a blank line parts from the declaration, as a module's banner, is about something else.
 * A declaration sharing its first line with what comes before it, as a field of `{ a: Int }` does,
 * has none, since a comment above that line is about what starts it. Each comment shows without
 * its `#` and the one space after it.
 */

import { localFunctionOf } from '../../../compiler/binder/entities/variables.ts';
import type { Checker } from '../../../compiler/checker/check.ts';
import type { Denotation } from '../../../compiler/checker/surface/denotation.ts';
import { programModule } from '../../../compiler/program/modules.ts';
import type { SyntaxNode, SyntaxTree } from '../../../compiler/syntax/tree/index.ts';
import { extentIn } from '../../../compiler/syntax/tree/traversal.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import { lineMapOf } from '../../../foundation/text/line-map.ts';
import type { SourceText } from '../../../foundation/text/source-text.ts';
import { textOf } from '../../../foundation/text/span.ts';
import { declaringNameOf, declaringNodeOf } from './declaring-node.ts';
import { importedModule } from './namespaces.ts';

type Declared = Denotation['declared'];

/** What documents what `declared` names (banner); undefined for nothing. */
export function documentationOf(checker: Checker, declared: Declared): string | undefined {
  return docstringOf(checker, declared) ?? commentsAboveDeclaration(checker, declared);
}

/** The docstring of what `declared` names, for the declarations that may have one (§2.3). */
function docstringOf(checker: Checker, declared: Declared): string | undefined {
  switch (declared.kind) {
    case 'function':
      return declared.declaration.doc?.value;
    case 'type': {
      const { entity } = declared;
      return entity.kind === 'type' && 'doc' in entity.declaration
        ? entity.declaration.doc?.value
        : undefined;
    }
    case 'namespace':
      return importedModule(checker, declared.entity)?.tree.root.doc?.value;
    case 'variable': {
      const local = localFunctionOf(declared.entity);
      return local?.kind === 'FunctionDeclaration' ? local.doc?.value : undefined;
    }
    default:
      return undefined;
  }
}

/**
 * The comments above the declaration `declared` names; none for a namespace, whose import's
 * comments are about the import.
 */
function commentsAboveDeclaration(checker: Checker, declared: Declared): string | undefined {
  const place = declared.kind === 'namespace' ? undefined : declaringNameOf(checker, declared);
  if (place === undefined) {
    return undefined;
  }
  const { tree } = programModule(checker.program, place.module);
  return commentsAbove(tree, declaringNodeOf(tree, place.name));
}

const commentMark = /^# ?/u;

/** The comments of `tree` right above `node` (banner), one line each. */
export function commentsAbove(tree: SyntaxTree, node: SyntaxNode): string | undefined {
  const { source } = tree;
  const { start } = extentIn(tree, node);
  if (!startsLine(source, start)) {
    return undefined;
  }
  const byLine = ownLineComments(tree);
  const block: string[] = [];
  for (let line = lineMapOf(source).positionAt(start).line - 1; byLine.has(line); line -= 1) {
    block.unshift((byLine.get(line) ?? '').replace(commentMark, ''));
  }
  return block.length === 0 ? undefined : block.join('\n');
}

const ownLines = new WeakMap<SyntaxTree, ReadonlyMap<number, string>>();

/**
 * The comments of `tree` on a line of their own, by line, read once a tree: a completion list asks
 * what documents each declaration it offers.
 */
function ownLineComments(tree: SyntaxTree): ReadonlyMap<number, string> {
  const { source, comments } = tree;
  return memo(
    ownLines,
    tree,
    () =>
      new Map(
        comments
          .filter(({ span }) => startsLine(source, span.start))
          .map(({ span }) => [lineMapOf(source).positionAt(span.start).line, textOf(source, span)]),
      ),
  );
}

/** Whether only spaces stand before `offset` on its line. */
function startsLine(source: SourceText, offset: number): boolean {
  const lines = lineMapOf(source);
  const { start } = lines.lineSpan(lines.positionAt(offset).line);
  return textOf(source, { start, end: offset }).trim() === '';
}
