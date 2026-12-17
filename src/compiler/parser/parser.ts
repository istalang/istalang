/**
 * The parsing context every grammar function receives: cursor, diagnostics, speculation, and the
 * entry points of each grammar category.
 *
 * Grammar categories (expressions, types, patterns, statements, declarations) call one another in
 * cycles: an `is` expression holds a pattern, and a pattern compares a field against an expression.
 * So a category reaches another only through this context, which grammar/index.ts wires once. What
 * several categories share without calling a category (qualified names, literals, parameters,
 * struct parts) lives in `grammar/parts/`, which every category may import. dependency-cruiser
 * enforces both rules.
 *
 * The parser reads text positions: tokens carry them, and so do its own decisions. A node it makes
 * gets its span anchored to the segment being parsed (syntax/tree/positions.ts), and reading a
 * node's position back goes through the segments' starts, which the tree keeps. Layout starts a
 * header segment for each item of a module or a trait standing on lines of its own, and a function
 * that is such an item parses its body as a segment of its own (`inFunctionBody`); where the parse
 * stands among them is ./segment-places.ts, and the bodies parsed are ./function-bodies.ts.
 *
 * Speculation settles ambiguities such as `name<…>(` against a comparison (§8.1), and `a, b = …`
 * against a comma that belongs to an enclosing call. A failed attempt is undone completely, cursor
 * (cursor/index.ts) and diagnostics together, and while speculating, recovery gives up instead of
 * skipping tokens. A failed guess therefore costs only the tokens a well-formed one would have read.
 * Attempts fail on anything they report (`speculate`), but type arguments also tolerate a name found
 * missing (`speculateCutShort`): a name cut short while code is typed keeps their reading and its own
 * diagnostic, so `echo<String.>("hi")` stays a call, not a chain of comparisons. Any other error,
 * however whole the shape around it, brings back what the base reading parses cleanly.
 */

import type { Diagnostic } from '../../foundation/diagnostics/diagnostic.ts';
import { lineMapOf } from '../../foundation/text/line-map.ts';
import type { SourceText } from '../../foundation/text/source-text.ts';
import { type Span, textOf } from '../../foundation/text/span.ts';
import type { FunctionDeclaration } from '../syntax/declarations/functions.ts';
import type { Declaration } from '../syntax/declarations/index.ts';
import type { Expression } from '../syntax/expressions/index.ts';
import type { PrecedenceLevel } from '../syntax/expressions/operators/precedence.ts';
import type { Pattern } from '../syntax/patterns/index.ts';
import type { Statement } from '../syntax/statements/index.ts';
import type { TemplateValue, Token, TokenKind } from '../syntax/tokens/index.ts';
import type { ContextualWord } from '../syntax/tokens/words/keywords.ts';
import type { Identifier, Invalid, Missing } from '../syntax/tree/node.ts';
import { type AnchoredSpan, spanIn } from '../syntax/tree/positions.ts';
import type { TypeNode } from '../syntax/types/index.ts';
import type { TypeLevel } from '../syntax/types/readings.ts';
import { Cursor, type CursorKind } from './cursor/index.ts';
import { endsLine } from './cursor/tokens.ts';
import { parserDiagnostics } from './diagnostics.ts';
import { FunctionBodies } from './function-bodies.ts';
import { SegmentPlaces } from './segment-places.ts';

/** How the grammar reads an opener on the next line of a list (§2.1). */
export type ListItemStart = 'always' | 'glued' | 'never';

/** The entry point of each grammar category, wired in by grammar/index.ts. */
export interface Grammar {
  readonly expression: (parser: Parser, minLevel: PrecedenceLevel) => Expression;
  /**
   * Continues an expression whose leftmost operand is already parsed. This, `startsExpression` and
   * `typeApplication` sit here so parselets re-enter the Pratt engine without importing it, a cycle.
   */
  readonly continueExpression: (
    parser: Parser,
    left: Expression,
    minLevel: PrecedenceLevel,
  ) => Expression;
  readonly startsExpression: (parser: Parser) => boolean;
  /**
   * The value after `=`, `return` or a key's `:`, `opener` starting its line or entry: an indented
   * value when the line ends there or in `T:` (§3.2), else an expression.
   */
  readonly value: (parser: Parser, opener: number) => Expression;
  /**
   * Whether an item-start on a new list line (§2.1) depends on glue to its operand.
   */
  readonly lineStartRole: (kind: CursorKind, next: CursorKind) => ListItemStart;
  readonly type: (parser: Parser, minLevel: TypeLevel) => TypeNode;
  /** A parameter's type, the one place `&T` is allowed (§7.3). */
  readonly parameterType: (parser: Parser) => TypeNode;
  /** A parameter's pattern (§6.1), the one place `{…}` stands for `struct{…}`. */
  readonly parameterPattern: (parser: Parser) => Pattern;
  /** `<A, B>`, starting at the `<`. */
  readonly typeArguments: (parser: Parser) => readonly TypeNode[];
  /**
   * `<A, B>` after a name, starting at the `<`, where the `<` may be a comparison (§8.1): undefined
   * when it is one. Expressions and patterns tell them apart by this one rule.
   */
  readonly nameTypeArguments: (parser: Parser) => readonly TypeNode[] | undefined;
  readonly typeApplication: (parser: Parser, left: Expression) => Expression | undefined;
  readonly pattern: (parser: Parser) => Pattern;
  readonly statement: (parser: Parser) => Statement | Invalid;
  /** A declaration only the top level allows, or undefined if none starts here. */
  readonly topLevelDeclaration: (parser: Parser) => Declaration | undefined;
  /** A function with a body, starting at `fn` or `async`: top-level or local. */
  readonly functionDeclaration: (parser: Parser) => FunctionDeclaration;
}

/**
 * How deeply grammar entries may nest. Each level costs a bounded number of host stack frames, so
 * this keeps parsing far from the stack's limit while exceeding anything written by hand.
 */
export const nestingLimit = 200;

export class Parser {
  #cursor: Cursor;
  readonly #source: SourceText;
  readonly #grammar: Grammar;
  readonly #diagnostics: Diagnostic[] = [];
  #speculationDepth = 0;
  /** How many required names were found missing (`identifier`), each reported once. */
  #missingNames = 0;
  readonly #nesting: { depth: number };
  /** Where the parse stands among segments, and where each starts in the text. */
  readonly segments: SegmentPlaces;
  /** The body of each function parsed. */
  readonly bodies = new FunctionBodies();

  constructor(source: SourceText, cursor: Cursor, grammar: Grammar, nesting = { depth: 0 }) {
    this.#source = source;
    this.segments = new SegmentPlaces(source.path);
    this.#cursor = cursor;
    this.#nesting = nesting;
    this.#grammar = grammar;
  }

  get cursor(): Cursor {
    return this.#cursor;
  }

  /**
   * Runs `parse` over a template value's own tokens (syntax/tokens/index.ts), whose `end` stands
   * where its `}` does; line breaks there are ignored, as in brackets (§2.1).
   */
  withinTemplateValue<Result>(value: TemplateValue, parse: () => Result): Result {
    const outer = this.#cursor;
    this.#cursor = new Cursor(value.tokens, value.span.start + 2);
    const result = this.#cursor.ignoringLineBreaks(parse);
    this.#cursor = outer;
    return result;
  }

  get diagnostics(): readonly Diagnostic[] {
    return this.#diagnostics;
  }

  get isSpeculating(): boolean {
    return this.#speculationDepth > 0;
  }

  report(diagnostic: Diagnostic): void {
    this.#diagnostics.push(diagnostic);
  }

  /** `span`, text positions in the segment being parsed, anchored to that segment. */
  anchor(span: Span): AnchoredSpan {
    return this.segments.anchor(span);
  }

  /** Starts a header segment at the next token, where a module's or a trait's item starts. */
  startHeader(): void {
    this.segments.enter('header', this.cursor.token.span.start);
  }

  /** Marks the next token as where the item of the header segment begun last starts. */
  markItemStart(): void {
    this.segments.markItemStart(this.cursor.token.span.start);
  }

  /**
   * Whether the item starting at `start` is a module's own, or a member of one, rather than nested
   * in a body: a header segment is begun for such an item alone (segment-places.ts).
   */
  isModuleItem(start: number): boolean {
    return this.segments.isHeaderItem(start);
  }

  /**
   * Runs `parse`, the body of a function starting at `start`, from here on: as a segment of its
   * own when that function is the item of the header segment being parsed, in the segment around
   * it when it is nested in one, as a local function is.
   */
  inFunctionBody<Result>(start: number, parse: () => Result): Result {
    if (!this.segments.isHeaderItem(start)) {
      return parse();
    }
    return this.segments.restoring(() => {
      this.segments.enter('body', this.cursor.previousEnd);
      return parse();
    });
  }

  /** The text positions of `span`, which this parser anchored. */
  textSpanOf(span: AnchoredSpan): Span {
    return spanIn(this.segments, span);
  }

  /** Where `node`, which this parser made, starts in the text. */
  startOf(node: { readonly span: AnchoredSpan }): number {
    return this.textSpanOf(node.span).start;
  }

  /**
   * Runs `parse` one level of nesting deeper, or returns undefined without running it once the
   * limit is reached (grammar/nesting.ts).
   */
  descend<Result>(parse: () => Result): Result | undefined {
    if (this.#nesting.depth >= nestingLimit) {
      return undefined;
    }
    this.#nesting.depth += 1;
    const result = parse();
    this.#nesting.depth -= 1;
    return result;
  }

  /** Runs `attempt`; if it returns undefined or reports anything, undoes all it did. */
  speculate<Result>(attempt: () => Result | undefined): Result | undefined {
    return this.#attempt(attempt, ({ reported }) => this.#diagnostics.length > reported);
  }

  /**
   * Runs `attempt`; if it returns undefined or reports anything but a name found missing, undoes
   * all it did. A kept attempt keeps those reports: a name cut short while code is typed.
   */
  speculateCutShort<Result>(attempt: () => Result | undefined): Result | undefined {
    return this.#attempt(
      attempt,
      ({ reported, missingNames }) =>
        this.#diagnostics.length - reported > this.#missingNames - missingNames,
    );
  }

  #attempt<Result>(
    attempt: () => Result | undefined,
    fails: (before: { readonly reported: number; readonly missingNames: number }) => boolean,
  ): Result | undefined {
    const mark = this.cursor.mark();
    const before = { reported: this.#diagnostics.length, missingNames: this.#missingNames };
    this.#speculationDepth += 1;
    const result = attempt();
    this.#speculationDepth -= 1;
    if (result === undefined || fails(before)) {
      this.cursor.reset(mark);
      this.#diagnostics.length = before.reported;
      this.#missingNames = before.missingNames;
      return undefined;
    }
    return result;
  }

  expression(minLevel: PrecedenceLevel = 'coalesce'): Expression {
    return this.#grammar.expression(this, minLevel);
  }

  continueExpression(left: Expression, minLevel: PrecedenceLevel = 'coalesce'): Expression {
    return this.#grammar.continueExpression(this, left, minLevel);
  }

  startsExpression(): boolean {
    return this.#grammar.startsExpression(this);
  }

  value(opener: number): Expression {
    return this.#grammar.value(this, opener);
  }

  /** The grammar's list boundary classification. */
  lineStartRole(kind: CursorKind, next: CursorKind): ListItemStart {
    return this.#grammar.lineStartRole(kind, next);
  }

  type(minLevel: TypeLevel = 'union'): TypeNode {
    return this.#grammar.type(this, minLevel);
  }

  parameterType(): TypeNode {
    return this.#grammar.parameterType(this);
  }

  /** An annotation's `name<…>` or `name<…>{…}` after `left` (§5.5), its `<` never compared. */
  readonly typeApplication = (left: Expression) => this.#grammar.typeApplication(this, left);

  typeArguments(): readonly TypeNode[] {
    return this.#grammar.typeArguments(this);
  }

  nameTypeArguments(): readonly TypeNode[] | undefined {
    return this.#grammar.nameTypeArguments(this);
  }

  parameterPattern(): Pattern {
    return this.#grammar.parameterPattern(this);
  }

  pattern(): Pattern {
    return this.#grammar.pattern(this);
  }

  statement(): Statement | Invalid {
    return this.#grammar.statement(this);
  }

  topLevelDeclaration(): Declaration | undefined {
    return this.#grammar.topLevelDeclaration(this);
  }

  functionDeclaration(): FunctionDeclaration {
    return this.#grammar.functionDeclaration(this);
  }

  textOf(token: { readonly span: Span }): string {
    return textOf(this.#source, token.span);
  }

  /** The text `node`, which this parser made, covers. */
  textOfNode(node: { readonly span: AnchoredSpan }): string {
    return textOf(this.#source, this.textSpanOf(node.span));
  }

  /** Whether the cursor stands at `word`, a keyword only in one position, a name elsewhere (§2.2). */
  atWord(word: ContextualWord): boolean {
    return this.cursor.at('identifier') && this.textOf(this.cursor.token) === word;
  }

  /**
   * The column layout sees a token at. For the first token on a line, that is the line's
   * indentation.
   */
  columnOf(token: { readonly span: Span }): number {
    return lineMapOf(this.#source).positionAt(token.span.start).column;
  }

  /** The indentation of the line that `offset` is on: the column of its first token. */
  indentationAt(offset: number): number {
    return this.columnOf(this.cursor.lineHead(offset));
  }

  /** Whether two offsets lie on the same line. */
  onSameLine(first: number, second: number): boolean {
    const lineMap = lineMapOf(this.#source);
    return lineMap.positionAt(first).line === lineMap.positionAt(second).line;
  }

  /**
   * The span from `start` to the end of the last consumed token. A node starts at its first child
   * or its first consumed token, never at the next token's position taken beforehand: a missing
   * child sits before any whitespace, and would fall outside its parent.
   */
  spanFrom(start: number): AnchoredSpan {
    return this.anchor(this.textSpanFrom(start));
  }

  /** As `spanFrom`, in text positions: where a diagnostic about what was just read points. */
  textSpanFrom(start: number): Span {
    return { start, end: Math.max(start, this.cursor.previousEnd) };
  }

  /** Where the next token is, or just after the last one when a line break or the end is next. */
  get nextSpan(): Span {
    const { kind } = this.cursor;
    const at = this.cursor.previousEnd;
    return endsLine(kind) ? { start: at, end: at } : this.cursor.token.span;
  }

  /** Reports that `expected` should come next, pointing at what is there instead. */
  reportExpected(expected: string): void {
    this.report(parserDiagnostics.expected(this.nextSpan, expected, this.describeNext()));
  }

  /** Consumes `kind`, or reports it missing without consuming anything. */
  expect(kind: TokenKind): Token | undefined {
    const token = this.cursor.eat(kind);
    if (token === undefined) {
      this.reportExpected(`'${kind}'`);
    }
    return token;
  }

  /** A required name: consumed, or reported and returned with empty text. */
  identifier(what = 'a name'): Identifier {
    const token = this.cursor.eat('identifier');
    if (token !== undefined) {
      return { kind: 'Identifier', span: this.anchor(token.span), text: this.textOf(token) };
    }
    this.reportExpected(what);
    this.#missingNames += 1;
    return { kind: 'Identifier', span: this.#emptySpan(), text: '' };
  }

  /** A required node that isn't there: reported, and an empty Missing node returned. */
  missing(what: string): Missing {
    this.reportExpected(what);
    return this.placeholder();
  }

  /** A node an earlier diagnostic already explains as absent: empty, and not reported again. */
  placeholder(): Missing {
    return { kind: 'Missing', span: this.#emptySpan() };
  }

  /** How the next token reads in a message. */
  describeNext(): string {
    const { kind } = this.cursor;
    switch (kind) {
      case 'lineBreak':
        return 'the end of the line';
      case 'end':
        return this.cursor.inTemplateValue ? "'}'" : 'the end of the input';
      case 'template':
        return 'a template';
      case 'rawString':
        return 'a triple-quoted string';
      case 'identifier':
        return `name '${this.textOf(this.cursor.token)}'`;
      case 'integer':
      case 'float':
      case 'duration':
      case 'string':
      case 'unknown':
        return `'${this.textOf(this.cursor.token)}'`;
      default:
        return `'${kind}'`;
    }
  }

  #emptySpan(): AnchoredSpan {
    const at = this.cursor.previousEnd;
    return this.anchor({ start: at, end: at });
  }
}
