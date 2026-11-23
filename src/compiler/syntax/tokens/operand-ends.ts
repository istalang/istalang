/** A completed lexical operand allows an infix slash and an editor's infix completions. */
import type { Token, TokenKind } from './index.ts';

/** Whether `token` is an operand's last: a name, a literal, a closing bracket, `?` or `!`. */
export function endsOperand(token: Token | undefined): token is Token {
  return token !== undefined && operandEnds.has(token.kind);
}

const operandEnds: ReadonlySet<TokenKind> = new Set([
  'identifier',
  'integer',
  'float',
  'duration',
  'regex',
  'rawString',
  'string',
  'template',
  'true',
  'false',
  'none',
  ')',
  ']',
  '}',
  '?',
  '!',
]);
