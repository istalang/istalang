/**
 * The parser's entry: a scanned source file to its syntax tree.
 *
 * Parsing is total. Whatever the input, it returns a complete tree, with Missing and Invalid nodes
 * where the source is wrong and a diagnostic explaining each (syntax/tree/node.ts). The tree
 * carries the scanner's diagnostics before its own, so a later phase reads one list per file.
 *
 * Given the tree of the text before an edit, the new tree keeps that tree's nodes for every segment
 * the edit left alike (incremental/reuse.ts), so what later phases derived from them outlives the
 * edit.
 */

import type { Diagnostic } from '../../foundation/diagnostics/diagnostic.ts';
import type { SourceText } from '../../foundation/text/source-text.ts';
import { scanWithGoals } from '../scanner/scan.ts';
import type { RegexToken, ScanResult, Token } from '../syntax/tokens/index.ts';
import { matchPunctuator } from '../syntax/tokens/lexical/punctuators.ts';
import { visitTokens } from '../syntax/tokens/walk.ts';
import type { SyntaxTree } from '../syntax/tree/index.ts';
import type { SegmentBases } from '../syntax/tree/positions.ts';
import type { TypeNode } from '../syntax/types/index.ts';
import { parseModule } from './grammar/declarations/declaration.ts';
import { lineStartRole } from './grammar/expressions/expression.ts';
import { createParser } from './grammar/index.ts';
import { bodiesHeldBy } from './incremental/held-bodies.ts';
import { reusingSegments } from './incremental/reuse.ts';
import { spellingsOf } from './segment-texts.ts';
import { slashGoalResolver } from './slash-goals.ts';

/** Scans with this grammar's disambiguation of slash literals. All source tools share the result. */
export function scan(source: SourceText): ScanResult {
  return scanWithGoals(source, slashGoalResolver(source));
}

export function parse(source: SourceText, scanned: ScanResult, previous?: SyntaxTree): SyntaxTree {
  const parser = createParser(source, scanned);
  const root = parseModule(parser);
  const diagnostics = [...scanned.diagnostics, ...parser.diagnostics];
  const regexes = source.text.includes('/') ? regexTokensIn(scanned.tokens) : [];
  const parsed = {
    source,
    root,
    regexes,
    bases: parser.segments.bases,
    comments: scanned.comments,
    diagnostics,
  };
  const recorded = { ...parsed, bodies: parser.bodies.recorded };
  parser.segments.seal(spellingsOf(recorded));
  return previous === undefined
    ? { ...parsed, bodies: bodiesHeldBy([root], recorded.bodies) }
    : reusingSegments(recorded, previous);
}

/** `source` scanned and parsed, with no tree before it. */
export function parseSource(source: SourceText): SyntaxTree {
  return parse(source, scan(source));
}

/**
 * A type-argument list written apart from any module, `<Int, Box<String>>`, as a host names a
 * generic function's instance (`ista build --start 'wrap<Int>'`, §17.3): its type nodes, in a
 * segment of their own, and what is wrong with the text, text left after the list included.
 */
export function parseTypeArgumentList(source: SourceText): {
  readonly typeArguments: readonly TypeNode[];
  /** Where their segment lies in `source`. */
  readonly bases: SegmentBases;
  readonly diagnostics: readonly Diagnostic[];
} {
  const scanned = scan(source);
  const parser = createParser(source, scanned);
  const typeArguments = parser.typeArguments();
  if (parser.cursor.kind !== 'end') {
    parser.reportExpected('the end of the type arguments');
  }
  return {
    typeArguments,
    bases: parser.segments,
    diagnostics: [...scanned.diagnostics, ...parser.diagnostics],
  };
}

/** A broken list marks an item whose leading symbol would continue the previous item with a space. */
export function needsLeadingComma(text: string): boolean {
  const first = matchPunctuator(text, 0);
  return first !== undefined && lineStartRole(first, 'end') === 'glued';
}

/**
 * Only slash literals can change token boundaries when the same text is parsed in a new context.
 */
function regexTokensIn(tokens: readonly Token[]): readonly RegexToken[] {
  const regexes: RegexToken[] = [];
  visitTokens(tokens, (token) => {
    if (token.kind === 'regex') {
      regexes.push(token);
    }
  });
  return regexes;
}
