/**
 * Declarations and the module (spec §5.1). A declaration with members prints them in braces,
 * `struct Req { id: Int, value: String }`, when that line fits a compressed form's width
 * (layout/compact.ts), else indented under its `:`, one per line: the tree doesn't record which
 * was written, and one canonical form per width is the point. A variant's fields are its parameters, listed in parentheses as a function's are.
 *
 * A docstring stands first in an indented body; a declaration without one takes it on the next
 * line, deeper (§3.2).
 */

import { builders } from 'prettier/doc';
import { membersAsWritten } from '../compiler/syntax/declarations/associated-types.ts';
import {
  type TypeParameters,
  writtenTypeParametersOf,
} from '../compiler/syntax/declarations/binders.ts';
import {
  type FunctionDeclaration,
  functionWords,
  headModifiers,
  writtenMarkOf,
} from '../compiler/syntax/declarations/functions.ts';
import type {
  Declaration,
  DeclarationPart,
  Documented,
  Module,
} from '../compiler/syntax/declarations/index.ts';
import type {
  ImportItem,
  ModuleDirective,
} from '../compiler/syntax/declarations/module-directives.ts';
import { headClauseOf } from '../compiler/syntax/declarations/type-declarations.ts';
import type { Annotation } from '../compiler/syntax/items.ts';
import { modifiersAroundMark, modifiersText } from '../compiler/syntax/tokens/words/modifiers.ts';
import { bodyOf, type SyntaxNode } from '../compiler/syntax/tree/index.ts';
import type { Identifier } from '../compiler/syntax/tree/node.ts';
import { parentOf } from '../compiler/syntax/tree/traversal.ts';
import { bareOperandOf, type ConditionNode } from '../compiler/syntax/types/conditions.ts';
import { isUnnamedType } from '../compiler/syntax/types/nested-positions.ts';
import { isPackInfer, namedTypeText } from '../compiler/syntax/types/readings.ts';
import { opened } from './expressions/indented-values.ts';
import { importBlock } from './imports.ts';
import { annotated, docBelow, functionBody, indentedBody } from './layout/bodies.ts';
import { bracedOrIndented, compactGroup } from './layout/compact.ts';
import { itemLines, keepsItsLines, spacedDeclaration } from './layout/item-lines.ts';
import { angled, bracketed } from './layout/lists.ts';
import type { Printer, Printers } from './printer.ts';
import { printedRelation, signatureTailDoc } from './types.ts';

const { hardline, join } = builders;

type DeclarationKind =
  | Exclude<
      Declaration | DeclarationPart,
      { kind: 'VariableDeclaration' | 'Docstring' | ModuleDirective['kind'] | ImportItem['kind'] }
    >
  | Module
  | Annotation;

/**
 * `struct Name<T>`, its head's clause (`headClauseOf`), and its members: what a declaration with
 * members prints, its `head` the words before its name.
 */
function typeDeclarationDoc(
  printer: Printer,
  node: Extract<DeclarationKind, { readonly typeParameters: TypeParameters }> & Documented,
  head: string,
  items: readonly SyntaxNode[],
): builders.Doc {
  const clause = headClauseOf(node);
  // What a head asserts is left out of normalized code (`Printer.printsAssertions`).
  const printed = clause?.word !== 'implements' || printer.printsAssertions ? clause : undefined;
  return spacedDeclaration(
    node,
    annotated(printer, node, [
      head,
      named(printer, node.name, node.typeParameters),
      printed === undefined ? '' : [` ${printed.word} `, printer.print(printed.condition)],
      members(printer, node, items),
    ]),
  );
}

/** Whether a binder's `condition` is a bare `_`, which asks nothing, so the formatter leaves it out. */
export function asksNothing(condition: ConditionNode): boolean {
  const operand = bareOperandOf(condition);
  return operand !== undefined && isUnnamedType(operand);
}

/**
 * A binder's condition after its name: after `:` where it starts bare, else after a space, its
 * keyword starting it; none for `_`, which asks nothing (proposal 22, decision 23).
 */
function conditionAfterName(printer: Printer, condition: ConditionNode | undefined): builders.Doc {
  if (condition === undefined || asksNothing(condition)) {
    return '';
  }
  const [first] = condition.alternatives.flat();
  const bare = first?.kind !== 'ConditionPart' || printedRelation(printer, first) === undefined;
  return [bare ? ': ' : ' ', printer.print(condition)];
}

/** `name<T, U>`: what every named declaration starts with. */
function named(printer: Printer, name: Identifier, parameters: TypeParameters): builders.Doc {
  return [printer.print(name), angled(printer, parameters)];
}

function functionDoc(printer: Printer, node: FunctionDeclaration): builders.Doc {
  const modifiers = headModifiers(node);
  const [beforeMark, afterMark] = modifiersAroundMark(modifiers);
  // A named mark is a node whose comments, written before the head, print before all its words,
  // ahead of the group a body may break.
  const mark = writtenMarkOf(node);
  const marked =
    mark === undefined
      ? modifiersText(modifiers)
      : printer.withComments(mark, [beforeMark, namedTypeText(mark), ' ', afterMark]);
  const header = [
    `${functionWords(node)} `,
    node.owner === undefined ? '' : [printer.print(node.owner), '.'],
    named(printer, node.name, writtenTypeParametersOf(node.typeParameters)),
    bracketed(printer, node, ['(', ')'], node.parameters),
    signatureTailDoc(printer, node),
  ];
  const body = bodyOf(printer.tree, node);
  return body === undefined
    ? [marked, header, docBelow(printer, node.doc)]
    : [marked, compactGroup([header, ':', functionBody(printer, node.doc, body)])];
}

/**
 * `members` in braces, `{ a: Int, b: Int }`, when that line fits a compressed form's width, else
 * indented under the header's `:`; or the docstring alone below a header without members.
 */
function members(
  printer: Printer,
  node: SyntaxNode & Documented,
  items: readonly SyntaxNode[],
): builders.Doc {
  if (items.length === 0) {
    return [printer.dangling(node), docBelow(printer, node.doc)];
  }
  // A docstring has no place on one line, nor do the comments and blank lines `keepsItsLines` finds.
  if (node.doc !== undefined || keepsItsLines(printer, node, items)) {
    // A comment after the braces' `{` of `struct S { …` ends the header's line.
    return [':', printer.dangling(node), indentedBody(printer, node.doc, items)];
  }
  const docs = items.map((item) => printer.print(item));
  return bracedOrIndented({
    before: '',
    braced: [' { ', join(', ', docs), ' }'],
    header: ':',
    rows: (newline) => join(newline, docs),
  });
}

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
export const declarationPrinters: Printers<DeclarationKind> = {
  Module: (printer, node) => {
    const imports = node.items.filter((item) => item.kind === 'ImportDeclaration');
    const exports = node.items.filter((item) => item.kind === 'ExportDeclaration');
    const others = node.items.filter(
      (item) => item.kind !== 'ImportDeclaration' && item.kind !== 'ExportDeclaration',
    );
    const sections = [
      node.doc === undefined ? [] : [printer.print(node.doc)],
      imports.length === 0 ? [] : [importBlock(printer, imports)],
      exports.length === 0 ? [] : [importBlock(printer, exports)],
      others.length === 0 ? [] : [itemLines(printer, others)],
    ].flat();
    // A module without items prints nothing of its own: its comments lead it
    // (comments/comments.ts).
    return sections.length === 0 ? '' : [join([hardline, hardline], sections), hardline];
  },
  Annotation: (printer, node) => ['@', printer.print(node.value)],
  FunctionDeclaration: (printer, node) =>
    spacedDeclaration(node, annotated(printer, node, functionDoc(printer, node))),
  StructDeclaration: (printer, node) =>
    typeDeclarationDoc(printer, node, 'struct ', membersAsWritten(node)),
  SharedStructDeclaration: (printer, node) =>
    typeDeclarationDoc(printer, node, 'shared struct ', membersAsWritten(node)),
  ExternStructDeclaration: (printer, node) =>
    typeDeclarationDoc(
      printer,
      node,
      `${modifiersText({ extern: 'extern', handle: node.handle })}struct `,
      membersAsWritten(node),
    ),
  ExternConstantDeclaration: (printer, node) =>
    annotated(printer, node, ['extern ', printer.print(node.name), ': ', printer.print(node.type)]),
  ContextConstantDeclaration: (printer, node) =>
    annotated(printer, node, [
      'ista const ',
      printer.print(node.name),
      node.type === undefined ? '' : [': ', printer.print(node.type)],
      ' ',
      opened(printer, '=', node.initializer),
    ]),
  EnumDeclaration: (printer, node) =>
    typeDeclarationDoc(printer, node, 'enum ', membersAsWritten(node)),
  AssociatedType: (printer, node) =>
    annotated(printer, node, ['type ', printer.print(node.name), ' = ', printer.print(node.type)]),
  RequiredAssociatedType: (printer, node) =>
    annotated(printer, node, ['type ', printer.print(node.binder)]),
  // A variant's fields are its parameters (spec §5.3), so they print as a parameter list; one
  // without fields is its name alone, but for comments its parentheses hold.
  Variant: (printer, node) =>
    annotated(printer, node, [
      printer.print(node.name),
      node.fields.length === 0 && printer.dangling(node) === ''
        ? ''
        : bracketed(printer, node, ['(', ')'], node.fields),
    ]),
  TraitDeclaration: (printer, node) => typeDeclarationDoc(printer, node, 'trait ', node.members),
  ShapeDeclaration: (printer, node) =>
    typeDeclarationDoc(printer, node, 'shape ', node.fields.entries),
  TypeAliasDeclaration: (printer, node) =>
    annotated(printer, node, [
      'type ',
      named(printer, node.name, node.typeParameters),
      ' = ',
      printer.print(node.type),
    ]),
  TypeBinder: (printer, node) => [
    node.variance === undefined ? '' : [node.variance, ' '],
    node.isPack && !isPackInfer(parentOf(printer.tree, node)) ? '...' : '',
    printer.print(node.name),
    conditionAfterName(printer, node.condition),
    node.defaultType === undefined ? '' : [' = ', printer.print(node.defaultType)],
  ],
  DeclaredField: (printer, node) =>
    annotated(printer, node, [
      node.isRest ? '...' : '',
      printer.print(node.name),
      node.type === undefined ? '' : [': ', printer.print(node.type)],
      node.defaultValue === undefined ? '' : [' ', opened(printer, '=', node.defaultValue)],
    ]),
  FieldSpread: (printer, node) => ['...', printer.print(node.type)],
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.
