/**
 * A function's and a declared type's declaration as code to read, in a hover or in documentation
 * (documentation/), laid out as the formatter lays out source, narrower: a hover's pane and a page's
 * column are narrower than an editor (`readingWidth`).
 *
 * - A function shows its signature (signatures.ts). The formatter takes a function only with its
 *   body, so the signature is formatted with a stand-in body, which is then cut off.
 * - A struct, an enum or a trait shows its declaration: its header as written and its members, a
 *   field, a variant or an associated type as written and a trait's function by its signature, so
 *   no body or docstring shows. An alias shows its declaration in documentation alone; a hover shows
 *   the type it names (hover/index.ts).
 * - A hover is a glance at one's own code: its annotations show, and past `glancedMembers` members a
 *   comment says how many more there are. Documentation is a type's public face, whole: every public
 *   member under the comments documenting it, and only a comment for the private ones, whose names a
 *   user can't write; a default naming one is elided, as a signature's defaults are. Its annotations, which talk to the compiler, are left out, as a signature's are.
 * - `…`, which stands for elided text (a default value), is no syntax: it is formatted as a name
 *   absent from the code and put back after.
 * Code the formatter refuses, as where a type reads in a form no source writes, shows as built.
 */

import type { TypeEntity } from '../../../compiler/binder/entities/types.ts';
import type { Checker } from '../../../compiler/checker/check.ts';
import { programModule } from '../../../compiler/program/modules.ts';
import { membersAsWritten } from '../../../compiler/syntax/declarations/associated-types.ts';
import { typeParametersOf } from '../../../compiler/syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../compiler/syntax/declarations/functions.ts';
import { nameDeclaredBy } from '../../../compiler/syntax/declarations/index.ts';
import {
  headClauseOf,
  type ShapeDeclaration,
  type TraitDeclaration,
} from '../../../compiler/syntax/declarations/type-declarations.ts';
import type { SyntaxNode, SyntaxTree } from '../../../compiler/syntax/tree/index.ts';
import type { Invalid } from '../../../compiler/syntax/tree/node.ts';
import { extentIn, nodesUnder } from '../../../compiler/syntax/tree/traversal.ts';
import { formatTextWithin } from '../../../formatter/format.ts';
import { isPrivate } from '../../../foundation/language/names/naming.ts';
import { lineMapOf } from '../../../foundation/text/line-map.ts';
import { type Span, textOf } from '../../../foundation/text/span.ts';
import { commentsAbove } from '../reading/documentation.ts';
import { signatureOf } from './signatures.ts';

/** The width code to read keeps within: narrower than source's. */
const readingWidth = 80;

/** How many members a glance at a declared type shows before saying how many more it has. */
const glancedMembers = 20;

/** Who reads a declared type's declaration (banner). */
type Reading = 'glance' | 'documentation';

const elided = '…';

/** `declaration`'s signature, laid out to read (banner). */
export function signatureCode(checker: Checker, declaration: FunctionDeclaration): string {
  const { label } = signatureOf(checker, declaration);
  const formatted = formattedCode(`${label}: ${elided}`);
  return formatted === undefined ? label : formatted.replace(standInBody, '');
}

/** The stand-in body a signature is formatted with, and the `:` before it. */
const standInBody = /:\s*…$/u;

/** A declared type's declaration, as `reading` shows it (banner); undefined for other types. */
export function typeDeclarationCode(
  checker: Checker,
  entity: TypeEntity,
  reading: Reading = 'glance',
): string | undefined {
  const { declaration } = entity;
  const module = checker.bindings.moduleOf(entity);
  if (module === undefined) {
    return undefined;
  }
  const { tree } = programModule(checker.program, module);
  const members = membersOf(checker, tree, declaration);
  if (members === undefined) {
    return reading === 'documentation' && declaration.kind === 'TypeAliasDeclaration'
      ? textAt(tree, { ...extentIn(tree, declaration), start: unannotatedStart(tree, declaration) })
      : undefined;
  }
  const lines = reading === 'glance' ? glanced(members) : documented(tree, members);
  const header = headerText(tree, declaration, reading);
  const code =
    lines.length === 0 ? header : [`${header}:`, ...lines.map((line) => `  ${line}`)].join('\n');
  return formattedCode(code) ?? code;
}

/** A member of a declared type, and its text. */
interface ShownMember {
  readonly node: Exclude<MemberNode, Invalid>;
  readonly text: string;
}

type MemberNode =
  | ReturnType<typeof membersAsWritten>[number]
  | TraitDeclaration['members'][number]
  | ShapeDeclaration['fields']['entries'][number];

/** The first members' texts, and how many more there are. */
function glanced(members: readonly ShownMember[]): readonly string[] {
  const hidden = members.length - glancedMembers;
  return [
    ...members.slice(0, glancedMembers).map(({ text }) => text),
    ...(hidden > 0 ? [`# ${elided} ${hidden} more`] : []),
  ];
}

/** Each public member's text under the comments documenting it, and whether there are private ones. */
function documented(tree: SyntaxTree, members: readonly ShownMember[]): readonly string[] {
  const shown = members.filter(({ node }) => !isPrivateMember(node));
  return [
    ...shown.flatMap(({ node, text }) => {
      const comments = commentsAbove(tree, node)?.split('\n') ?? [];
      return [
        ...comments.map((line) => `# ${line}`.trimEnd()),
        withoutPrivateDefault(tree, node) ?? text,
      ];
    }),
    ...(shown.length < members.length ? [`# ${elided} private`] : []),
  ];
}

/** A field's text with `…` for a default naming what is private; undefined for any other member. */
function withoutPrivateDefault(tree: SyntaxTree, node: ShownMember['node']): string | undefined {
  if (node.kind !== 'DeclaredField' || node.defaultValue === undefined) {
    return undefined;
  }
  const named = nodesUnder(tree, node.defaultValue);
  if (!named.some((each) => each.kind === 'Identifier' && isPrivate(each.text))) {
    return undefined;
  }
  const { start } = extentIn(tree, node);
  return `${textAt(tree, { start, end: extentIn(tree, node.defaultValue).start })}${elided}`;
}

function isPrivateMember(node: ShownMember['node']): boolean {
  switch (node.kind) {
    case 'FieldSpread':
    case 'MappedField':
      return false;
    case 'FieldEntry':
      return node.field.kind === 'Identifier' && isPrivate(node.field.text);
    case 'Variant':
      return isPrivate(node.name.text);
    default:
      return isPrivate(nameDeclaredBy(node).text);
  }
}

/** The members of a declared type as source writes them; undefined for a type with none to list. */
function membersOf(
  checker: Checker,
  tree: SyntaxTree,
  declaration: TypeEntity['declaration'],
): readonly ShownMember[] | undefined {
  const members = memberNodesOf(declaration);
  return members?.flatMap((node) => {
    if (node.kind === 'Invalid') {
      return [];
    }
    const text =
      node.kind === 'FunctionDeclaration'
        ? signatureOf(checker, node).label
        : writtenText(tree, node);
    return [{ node, text }];
  });
}

function memberNodesOf(declaration: TypeEntity['declaration']): readonly MemberNode[] | undefined {
  switch (declaration.kind) {
    case 'StructDeclaration':
    case 'SharedStructDeclaration':
    case 'ExternStructDeclaration':
    case 'EnumDeclaration':
      return membersAsWritten(declaration);
    case 'ShapeDeclaration':
      return declaration.fields.entries;
    case 'TraitDeclaration':
      return declaration.members;
    default:
      return undefined;
  }
}

/**
 * A declaration's header as written: its annotations, where `reading` shows them, and its words
 * through its name and `<…>`, and the clause its head names (`headClauseOf`).
 */
function headerText(
  tree: SyntaxTree,
  declaration: TypeEntity['declaration'],
  reading: Reading,
): string {
  const { text } = tree.source;
  const { start } =
    reading === 'glance'
      ? extentIn(tree, declaration)
      : { start: unannotatedStart(tree, declaration) };
  const clause = headClauseOf(declaration);
  if (clause !== undefined) {
    return textOf(tree.source, { start, end: extentIn(tree, clause.condition).end });
  }
  const parameters =
    'typeParameters' in declaration ? typeParametersOf(declaration.typeParameters) : [];
  const last = parameters.at(-1);
  const end =
    last === undefined
      ? extentIn(tree, nameDeclaredBy(declaration)).end
      : text.indexOf('>', extentIn(tree, last).end) + 1;
  return textOf(tree.source, { start, end });
}

const nonSpace = /\S/u;

/** Where `declaration` starts past its annotations. */
function unannotatedStart(tree: SyntaxTree, declaration: TypeEntity['declaration']): number {
  const last = 'annotations' in declaration ? declaration.annotations?.at(-1) : undefined;
  const { text } = tree.source;
  if (last === undefined) {
    return extentIn(tree, declaration).start;
  }
  const { end } = extentIn(tree, last);
  return end + text.slice(end).search(nonSpace);
}

/** `node`'s text, as `textAt` reads it. */
function writtenText(tree: SyntaxTree, node: SyntaxNode): string {
  return textAt(tree, extentIn(tree, node));
}

/**
 * The text at `extent`, its lines after the first indented as deep past its first line's as they
 * were, so the text stands at any indentation.
 */
function textAt(tree: SyntaxTree, extent: Span): string {
  const lines = lineMapOf(tree.source);
  const { column } = lines.positionAt(extent.start);
  const [first = '', ...rest] = textOf(tree.source, extent).split('\n');
  return [first, ...rest.map((line) => `  ${line.slice(Math.min(column, indentOf(line)))}`)].join(
    '\n',
  );
}

function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

/** `code` formatted within the reading width, `…` kept (banner); undefined where it is refused. */
function formattedCode(code: string): string | undefined {
  const stand = standInName(code);
  const formatted = formatTextWithin(`${code.replaceAll(elided, stand)}\n`, readingWidth);
  return formatted?.trimEnd().replaceAll(stand, elided);
}

/** A name `code` doesn't hold, which a value or a field's name may be. */
function standInName(code: string): string {
  let name = 'elided';
  while (code.includes(name)) {
    name = `_${name}`;
  }
  return name;
}
