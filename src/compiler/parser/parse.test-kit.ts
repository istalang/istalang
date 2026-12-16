/**
 * Shared helpers for the parser's tests.
 *
 * Tests drive one grammar category at a time through the parsing context, exactly as the grammar
 * itself does, or a whole module through the parser's entry. Helpers return observations;
 * assertions stay in the tests. `rest` counts tokens the category left unparsed, so a test can tell
 * "parsed all of it" from "stopped early".
 */

import { soupOf } from '../../../test/soup.ts';
import { type Reported, reportedIn } from '../../foundation/diagnostics/diagnostic.test-kit.ts';
import type { Diagnostic } from '../../foundation/diagnostics/diagnostic.ts';
import { createSourceText, type SourceText } from '../../foundation/text/source-text.ts';
import type { FunctionDeclaration } from '../syntax/declarations/functions.ts';
import type { Block } from '../syntax/statements/index.ts';
import type { SyntaxNode, SyntaxTree } from '../syntax/tree/index.ts';
import type { Segment } from '../syntax/tree/positions.ts';
import { dump } from '../syntax/tree/tree.test-kit.ts';
import { parseModule } from './grammar/declarations/declaration.ts';
import { createParser } from './grammar/index.ts';
import { parse, scan } from './parse.ts';
import type { Parser } from './parser.ts';

export type Category = 'expression' | 'type' | 'pattern' | 'parameterType' | 'statement' | 'module';

interface Parsed {
  readonly source: SourceText;
  readonly node: SyntaxNode;
  /** The bodies of the functions parsed, which the tree holds apart from them. */
  readonly bodies: ReadonlyMap<FunctionDeclaration, Block>;
  /** Where each segment parsed starts, as a tree keeps it. */
  readonly bases: ReadonlyMap<Segment, number>;
  /** The parser's diagnostics; scanner diagnostics are left out. */
  readonly diagnostics: readonly Diagnostic[];
  readonly scanDiagnostics: readonly Diagnostic[];
  readonly rest: number;
}

const categories: Record<Category, (parser: Parser) => SyntaxNode> = {
  expression: (parser) => parser.expression(),
  type: (parser) => parser.type(),
  parameterType: (parser) => parser.parameterType(),
  pattern: (parser) => parser.pattern(),
  statement: (parser) => parser.statement(),
  module: parseModule,
};

/** `text` parsed as a whole module through the parser's entry. */
export function parseText(text: string): SyntaxTree {
  const source = createSourceText('example.ista', text);
  return parse(source, scan(source));
}

export function parseAs(category: Category, text: string): Parsed {
  const source = createSourceText('test.ista', text);
  const scanned = scan(source);
  const parser = createParser(source, scanned);
  const node = categories[category](parser);
  const rest = scanned.tokens.length - 1 - parser.cursor.index;
  return {
    source,
    node,
    bodies: parser.bodies.recorded,
    bases: parser.segments.bases,
    diagnostics: parser.diagnostics,
    scanDiagnostics: scanned.diagnostics,
    rest,
  };
}

/** The dump of what `parsed` parsed. */
export function dumpOf(parsed: Parsed): string {
  return dump(parsed, parsed.node);
}

/** The dump of a category parse that must succeed: consumed everything, reported nothing. */
export function dumpClean(category: Category, text: string): string {
  const parsed = parseAs(category, text);
  const problems = [
    ...parsed.scanDiagnostics.map((diagnostic) => diagnostic.message),
    ...parsed.diagnostics.map((diagnostic) => diagnostic.message),
    ...(parsed.rest > 0 ? [`${parsed.rest} tokens left unparsed`] : []),
  ];
  return problems.length === 0 ? dumpOf(parsed) : `NOT CLEAN: ${problems.join(' | ')}`;
}

/** Lines joined into one source text, so a test can show its layout line by line. */
export function lines(...source: readonly string[]): string {
  return source.join('\n');
}

/** `head`, then `body`'s lines indented under it: a block written as at a module's top level. */
export function blockUnder(head: string, body: string): string {
  return [
    head,
    ...body
      .trimEnd()
      .split('\n')
      .map((line) => `  ${line}`),
  ].join('\n');
}

/** The dump of an expression statement. */
export function expressionStatement(expression: string): string {
  return `(ExpressionStatement ${expression})`;
}

/** The dump of a block of statements. */
export function block(...statements: readonly string[]): string {
  return `(Block [${statements.join(' ')}])`;
}

/** The dump of a body holding one expression, as `if a: x` holds `x`. */
export function bodyOf(expression: string): string {
  return block(expressionStatement(expression));
}

/** The dump of an `if` with one branch, and an `else` if `elseBody` is given. */
export function ifThen(tested: string, body: string, elseBody?: string): string {
  const elseClause = elseBody === undefined ? '_' : `(ElseClause ${elseBody})`;
  return `(If [(ConditionalBranch ${tested} ${body})] ${elseClause})`;
}

/** The dump of a function with no type parameters, parameters or return type. */
export function functionOf(name: string, body: string): string {
  return `(FunctionDeclaration _ ${name} [] [] _ ${body})`;
}

/** The dump of a module of `items`. */
export function moduleOf(...items: readonly string[]): string {
  return `(Module [${items.join(' ')}])`;
}

/** The dump of a trait's field. */
export function field(name: string, type: string): string {
  return `(FieldDeclaration ${name} ${type})`;
}

/** The dump of a condition of one alternative, its `parts` as `part` dumps them. */
export function condition(...parts: readonly string[]): string {
  return `(Condition [[${parts.join(' ')}]])`;
}

/** The dump of a condition's part: `relation`, `_` for a bare one, and its operand. */
export function part(relation: string, operand: string): string {
  return `(ConditionPart ${relation} ${operand})`;
}

/** The dump of an anonymous struct type's field, or a shape's entry of one bare type. */
export function fieldEntry(name: string, type: string): string {
  return `(FieldEntry ${name} ${condition(part('_', type))})`;
}

/** The dump of a type binder with no variance, pack or default, its condition as dumped. */
export function typeBinder(name: string, written = '_'): string {
  return `(TypeBinder _ ${name} ${written} _)`;
}

/**
 * The dump of a field of a struct's or a variant's declaration, with its default's when it has one.
 */
export function declaredField(name: string, type: string, defaultValue = '_'): string {
  return `(DeclaredField ${name} ${type} ${defaultValue})`;
}

/** The dump of a variant's rest field, `...name: type` (§5.3). */
export function restField(name: string, type: string): string {
  return `(DeclaredField isRest ${name} ${type} _)`;
}

/** The dump of a named type without type arguments. */
export function named(name: string): string {
  return `(NamedType [${name}] [])`;
}

export const int = named('Int');

/** What a parse reported: each diagnostic's code and the text its span covers. */
export function reported(category: Category, text: string): Reported {
  const parsed = parseAs(category, text);
  return reportedIn(parsed.source, parsed.diagnostics);
}

const tokenFragments = [
  'a',
  'Pair',
  '_',
  'type',
  '42',
  '3.14',
  '5d',
  '"s"',
  'true',
  'none',
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  ',',
  ':',
  ';',
  '.',
  '..',
  '..=',
  '...',
  '?',
  '?.',
  '??',
  '+',
  '-',
  '*',
  '//',
  '<',
  '>',
  '==',
  '>=',
  '=',
  '->',
  '&',
  '|',
  '@',
  'fn',
  'async',
  'await',
  'not',
  'and',
  'or',
  'is',
  'as',
  'for',
  'in',
  'if',
  'struct',
  'match',
  '!',
  '`t ${a} u`',
  '`${',
  '`',
  '"""doc"""',
];

const separators = [' ', '', '\n', '\n    '];

/** Random token sequences, valid and broken, with line breaks between some of them. */
export const tokenSoup = soupOf(tokenFragments, separators, 30);

/**
 * A token soup with no `(` or `)`, so a surrounding call's parentheses are the only ones, and no
 * backtick: a template left open runs to the end of the text, past any closer (§3.1).
 */
export const parenFreeSoup = tokenSoup.map((text) => text.replaceAll(/[()`]/gu, ' '));
