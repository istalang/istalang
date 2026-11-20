/**
 * Wires the grammar categories into the parsing context (../parser.ts). This is the one module that
 * knows every category, so the categories themselves never import one another.
 */

import type { SourceText } from '../../../foundation/text/source-text.ts';
import type { ScanResult } from '../../syntax/tokens/index.ts';
import { type Grammar, Parser } from '../parser.ts';
import { parseTopLevelDeclaration } from './declarations/declaration.ts';
import { parseItemFunction } from './declarations/functions.ts';
import {
  continueExpression,
  parseExpression,
  startsExpression,
  startsItemOnNewLine,
} from './expressions/expression.ts';
import { parseValue } from './expressions/literals/indented-values.ts';
import { parseCommittedTypeApplication } from './expressions/postfix.ts';
import { nested } from './nesting.ts';
import { parseParameterPattern, parsePattern } from './patterns.ts';
import { parseStatement } from './statements/statement.ts';
import { parseParameterType, parseType, parseTypeArguments } from './types.ts';

/** Every entry that can recurse descends one level of nesting first (nesting.ts). */
const grammar: Grammar = {
  expression: (parser, minLevel) => nested(parser, () => parseExpression(parser, minLevel)),
  continueExpression,
  startsExpression,
  startsItemOnNewLine,
  value: (parser, opener) => nested(parser, () => parseValue(parser, opener)),
  type: (parser, minLevel) => nested(parser, () => parseType(parser, minLevel)),
  parameterType: (parser) => nested(parser, () => parseParameterType(parser)),
  typeArguments: parseTypeArguments,
  // Its type arguments and literal body nest through the entries that parse them.
  typeApplication: parseCommittedTypeApplication,
  pattern: (parser) => nested(parser, () => parsePattern(parser)),
  parameterPattern: (parser) => nested(parser, () => parseParameterPattern(parser)),
  statement: (parser) => nested(parser, () => parseStatement(parser)),
  topLevelDeclaration: parseTopLevelDeclaration,
  functionDeclaration: parseItemFunction,
};

/** A parser positioned at the first token of a scanned source. */
export function createParser(source: SourceText, scanned: ScanResult): Parser {
  return new Parser(source, scanned.tokens, grammar);
}
