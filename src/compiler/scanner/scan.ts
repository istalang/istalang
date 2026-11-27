/**
 * The scanner: source text → tokens, comments and diagnostics (spec §2.1).
 *
 * The grammar selects the lexical goal wherever a slash could denote division or a regex.
 * Malformed input still yields tokens and diagnostics. Tokens, comments and whitespace cover
 * the source exactly, so the formatter and editor can account for every character.
 *
 * This module owns the main loop: trivia, line starts, identifiers and unknown characters. Each
 * literal family lives in its own module. Characters that start no token are grouped into one
 * `unknown` token per run, so a pasted paragraph of prose costs one diagnostic, not one per letter.
 *
 * A template's values are code, scanned by the same loop up to the `}` that closes each: braces
 * opened inside a value are counted, and anything else that could hold a `}` (strings, templates)
 * is already one token. Their comments join the file's, in source order.
 */

import type { Diagnostic } from '../../foundation/diagnostics/diagnostic.ts';
import { codePointWidth } from '../../foundation/text/code-points.ts';
import { lineBreakLength } from '../../foundation/text/line-map.ts';
import type { SourceText } from '../../foundation/text/source-text.ts';
import {
  type Comment,
  rawStringDelimiter,
  type ScanResult,
  type Token,
} from '../syntax/tokens/index.ts';
import {
  endsLine,
  identifierRunEnd,
  isDecimalDigit,
  isIdentifierStart,
  isInlineWhitespace,
  isQuote,
} from '../syntax/tokens/lexical/characters.ts';
import { matchPunctuator } from '../syntax/tokens/lexical/punctuators.ts';
import type { ResolveSlashGoals } from '../syntax/tokens/slash-goals.ts';
import { isKeyword } from '../syntax/tokens/words/keywords.ts';
import { scannerDiagnostics } from './diagnostics.ts';
import { GoalTokens, type SlashChoice } from './goal-tokens.ts';
import type { ScannedLexeme } from './lexeme.ts';
import { scanNumber } from './numbers.ts';
import { RegexLiterals, slashGoal } from './regex.ts';
import { scanString } from './strings.ts';
import { type ScannedValue, scanRawString, scanTemplate } from './templates.ts';

/**
 * How deeply template values may nest. Each level costs a few host stack frames, so this keeps
 * scanning far from the stack's limit, as the parser's nesting limit does for parsing.
 */
const templateNestingLimit = 100;

/** Splits a source into tokens, comments and diagnostics; never throws. */
export function scanWithGoals(source: SourceText, resolveGoals: ResolveSlashGoals): ScanResult {
  return new Scanner(source, resolveGoals).run();
}

interface TemplateReading {
  readonly depth: number;
  readonly lexeme: ScannedLexeme;
  readonly comments: readonly Comment[];
  readonly diagnostics: readonly Diagnostic[];
}

class Scanner {
  readonly #resolveGoals: ResolveSlashGoals;
  #templates: Map<number, TemplateReading> | undefined;
  readonly #text: string;
  readonly #regex: RegexLiterals;
  readonly #comments: Comment[] = [];
  readonly #diagnostics: Diagnostic[] = [];
  #offset = 0;
  /** Current line's state: whether it has a token yet, and its first leading tab (§2.1). */
  #line: { hasToken: boolean; indentationTab?: number } = { hasToken: false };
  /** How many template values enclose the token being scanned. */
  #valueDepth = 0;

  constructor(source: SourceText, resolveGoals: ResolveSlashGoals) {
    this.#resolveGoals = resolveGoals;
    this.#text = source.text;
    this.#regex = new RegexLiterals(source);
  }

  run(): ScanResult {
    const { tokens } = this.#scanTokens(false);
    return { tokens, comments: this.#comments, diagnostics: this.#diagnostics };
  }

  /**
   * Scans tokens to the end of the text or, for a template's value, to the `}` closing it, and
   * adds the `end` token there.
   */
  #scanTokens(isValue: boolean): ScannedValue {
    const origin = this.#offset;
    const stream = new GoalTokens((previous, braces) => {
      this.#skipTrivia();
      if (
        this.#offset === this.#text.length ||
        (isValue && braces === 0 && this.#text[this.#offset] === '}')
      ) {
        return { token: this.#endToken() };
      }
      const goal = slashGoal(this.#text, this.#offset, previous, !this.#line.hasToken);
      if (goal === 'context') {
        const slash = this.#slashChoice();
        return { token: slash.read(false), slash };
      }
      return { token: this.#scanToken(goal === 'regex') };
    });
    let resolved = false;
    while (stream.read(stream.tokens.length).kind !== 'end') {
      if (!resolved && stream.needsGrammar) {
        this.#resolveGoals(stream, isValue ? origin : undefined);
        resolved = true;
      }
    }
    return {
      tokens: stream.tokens,
      end: this.#offset,
      closed: isValue && this.#text[this.#offset] === '}',
    };
  }

  /** A slash's two lengths share the preceding trivia. Any lookahead past it is provisional. */
  #slashChoice(): SlashChoice {
    this.#templates ??= new Map();
    const start = this.#offset;
    const line = { ...this.#line };
    const comments = this.#comments.length;
    const diagnostics = this.#diagnostics.length;
    const rewind = () => {
      this.#offset = start;
      this.#line = { ...line };
      this.#comments.length = comments;
      this.#diagnostics.length = diagnostics;
    };
    return {
      glued: !(endsLine(this.#text, start + 1) || isInlineWhitespace(this.#text[start + 1])),
      probe: () => {
        const regex = this.#regex.probe(start, !line.hasToken);
        if (regex !== undefined) {
          rewind();
          this.#offset = regex.span.end;
          this.#line.hasToken = true;
        }
        return regex;
      },
      read: (asRegex) => {
        rewind();
        return this.#scanToken(asRegex);
      },
    };
  }

  #endToken(): Token {
    const end = this.#offset;
    return { kind: 'end', span: { start: end, end }, firstOnLine: true };
  }

  /**
   * Scans the value of a template from `from`; the main loop goes on where the template ends.
   * Past the nesting limit, the value is refused and its `${` stays text.
   */
  #scanValue(from: number): ScannedValue | undefined {
    if (this.#valueDepth >= templateNestingLimit) {
      const span = { start: from - 2, end: from };
      this.#diagnostics.push(scannerDiagnostics.templateNestingTooDeep(span, templateNestingLimit));
      return undefined;
    }
    const outerLine = { ...this.#line };
    this.#offset = from;
    this.#valueDepth += 1;
    const value = this.#scanTokens(true);
    this.#valueDepth -= 1;
    this.#line = outerLine;
    return value;
  }

  /** Skips whitespace, line breaks and comments, tracking where lines start. */
  #skipTrivia(): void {
    while (this.#offset < this.#text.length && this.#startsTrivia(this.#offset)) {
      const breakLength = lineBreakLength(this.#text, this.#offset);
      if (breakLength > 0) {
        this.#offset += breakLength;
        this.#line = { hasToken: false };
      } else if (this.#text[this.#offset] === '#') {
        this.#skipComment();
      } else {
        if (this.#text[this.#offset] === '\t' && !this.#line.hasToken) {
          this.#line.indentationTab ??= this.#offset;
        }
        this.#offset += 1;
      }
    }
  }

  #startsTrivia(offset: number): boolean {
    const char = this.#text[offset];
    return isInlineWhitespace(char) || char === '#' || lineBreakLength(this.#text, offset) > 0;
  }

  #skipComment(): void {
    const start = this.#offset;
    while (this.#offset < this.#text.length && lineBreakLength(this.#text, this.#offset) === 0) {
      this.#offset += 1;
    }
    this.#comments.push({ span: { start, end: this.#offset } });
  }

  #scanToken(asRegex: boolean): Token {
    const start = this.#offset;
    const firstOnLine = !this.#line.hasToken;
    if (firstOnLine && this.#line.indentationTab !== undefined) {
      const tab = this.#line.indentationTab;
      this.#diagnostics.push(scannerDiagnostics.tabIndentation({ start: tab, end: tab + 1 }));
    }
    this.#line.hasToken = true;
    if (asRegex) {
      const regex = this.#regex.read(start, firstOnLine, this.#diagnostics);
      this.#offset = regex.span.end;
      return regex;
    }
    const scanLexeme = this.#lexemeScannerAt(start);
    const lexeme = scanLexeme === undefined ? this.#scanUnknownRun(start) : scanLexeme();
    this.#offset = lexeme.end;
    return { ...lexeme.token, span: { start, end: lexeme.end }, firstOnLine };
  }

  /**
   * The scanner for the lexeme starting at `start`, or undefined if none starts there. Choosing a
   * scanner has no side effects, so the unknown-run loop can use it as a test.
   */
  #lexemeScannerAt(start: number): (() => ScannedLexeme) | undefined {
    const text = this.#text;
    const char = text[start];
    if (isIdentifierStart(char)) {
      return () => scanWord(text, start);
    }
    if (isDecimalDigit(char)) {
      return () => scanNumber(text, start, this.#diagnostics);
    }
    if (text.startsWith(rawStringDelimiter, start)) {
      return () => scanRawString(text, start, this.#diagnostics);
    }
    if (isQuote(char)) {
      return () => scanString(text, start, this.#diagnostics);
    }
    if (char === '`') {
      return () => this.#templateAt(start);
    }
    const punctuator = matchPunctuator(text, start);
    return punctuator === undefined
      ? undefined
      : () => ({ end: start + punctuator.length, token: { kind: punctuator } });
  }

  /** A probe may read a whole template past a candidate regex and then rewind. Replaying its
   * token and local diagnostics keeps nested probes from scanning each interpolation twice. */
  #templateAt(start: number): ScannedLexeme {
    const read = () =>
      scanTemplate(this.#text, start, this.#diagnostics, (from) => this.#scanValue(from));
    if (this.#templates === undefined) {
      return read();
    }
    const cached = this.#templates.get(start);
    if (cached?.depth === this.#valueDepth) {
      for (const item of cached.comments) {
        this.#comments.push(item);
      }
      for (const item of cached.diagnostics) {
        this.#diagnostics.push(item);
      }
      return cached.lexeme;
    }
    const comments = this.#comments.length;
    const diagnostics = this.#diagnostics.length;
    const lexeme = read();
    this.#templates.set(start, {
      depth: this.#valueDepth,
      lexeme,
      comments: this.#comments.slice(comments),
      diagnostics: this.#diagnostics.slice(diagnostics),
    });
    return lexeme;
  }

  #scanUnknownRun(start: number): ScannedLexeme {
    let end = start;
    do {
      end += codePointWidth(this.#text, end);
    } while (
      end < this.#text.length &&
      !this.#startsTrivia(end) &&
      this.#lexemeScannerAt(end) === undefined
    );
    const span = { start, end };
    this.#diagnostics.push(
      scannerDiagnostics.unexpectedCharacter(span, this.#text.slice(start, end)),
    );
    return { end, token: { kind: 'unknown' } };
  }
}

/** A keyword or an identifier. */
function scanWord(text: string, start: number): ScannedLexeme {
  const end = identifierRunEnd(text, start);
  const word = text.slice(start, end);
  return { end, token: { kind: isKeyword(word) ? word : 'identifier' } };
}
