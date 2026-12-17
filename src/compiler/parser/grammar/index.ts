/**
 * Wires the grammar categories into the parsing context (../parser.ts). This is the one module that
 * knows every category, so the categories themselves never import one another.
 */

import { lineMapOf } from '../../../foundation/text/line-map.ts';
import type { SourceText } from '../../../foundation/text/source-text.ts';
import type { ScanResult, Token } from '../../syntax/tokens/index.ts';
import { unclosedBracketEnds } from '../../syntax/tokens/lexical/brackets.ts';
import type { SlashGoals } from '../../syntax/tokens/slash-goals.ts';
import { Cursor } from '../cursor/index.ts';
import { type Grammar, Parser } from '../parser.ts';
import { parseTopLevelDeclaration } from './declarations/declaration.ts';
import { parseItemFunction } from './declarations/functions.ts';
import {
  continueExpression,
  lineStartRole,
  nameTypeArguments,
  parseExpression,
  startsExpression,
} from './expressions/expression.ts';
import { parseValue } from './expressions/literals/indented-values.ts';
import { parseCommittedTypeApplication } from './expressions/postfix.ts';
import { nested } from './nesting.ts';
import { parseParameterType } from './parts/types/parameter-types.ts';
import { parseParameterPattern, parsePattern } from './patterns.ts';
import { parseStatement } from './statements/statement.ts';
import { parseType, parseTypeArguments } from './types.ts';

/** Every entry that can recurse descends one level of nesting first (nesting.ts). */
const grammar: Grammar = {
  expression: (parser, minLevel) => nested(parser, () => parseExpression(parser, minLevel)),
  continueExpression,
  startsExpression,
  lineStartRole,
  value: (parser, opener) => nested(parser, () => parseValue(parser, opener)),
  type: (parser, minLevel) => nested(parser, () => parseType(parser, minLevel)),
  parameterType: (parser) => nested(parser, () => parseParameterType(parser)),
  typeArguments: parseTypeArguments,
  nameTypeArguments,
  // Its type arguments and literal body nest through the entries that parse them.
  typeApplication: parseCommittedTypeApplication,
  pattern: (parser) => nested(parser, () => parsePattern(parser)),
  parameterPattern: (parser) => nested(parser, () => parseParameterPattern(parser)),
  statement: (parser) => nested(parser, () => parseStatement(parser)),
  topLevelDeclaration: parseTopLevelDeclaration,
  functionDeclaration: parseItemFunction,
};

/** A parser positioned at the first token of a scanned source. */
export function createParser(
  source: SourceText,
  scanned: Pick<ScanResult, 'tokens'> | SlashGoals,
  reading?: {
    readonly valueOrigin?: number | undefined;
    readonly nesting: { depth: number };
    readonly recoveredEnds?: ReadonlyMap<number, number>;
  },
): Parser {
  const { tokens } = scanned;
  const valueOrigin = reading?.valueOrigin;
  const goals = 'asRegex' in scanned ? scanned : undefined;
  const columnOf = (token: Token) => lineMapOf(source).positionAt(token.span.start).column;
  const indentation =
    valueOrigin === undefined
      ? {
          columnOf,
          unclosedEnds:
            goals === undefined
              ? unclosedBracketEnds(tokens, columnOf)
              : (reading?.recoveredEnds ?? new Map<number, number>()),
        }
      : undefined;
  return new Parser(
    source,
    new Cursor(tokens, valueOrigin, indentation, goals),
    grammar,
    reading?.nesting,
  );
}
