/** A template token encloses separate token lists for its interpolations. Source-order consumers
 * visit the template and then its nested tokens, omitting the end marker of every list. */
import type { RegexToken, Token } from './index.ts';

export function visitTokens(tokens: readonly Token[], visit: (token: Token) => void): void {
  for (const token of tokens) {
    if (token.kind !== 'end') {
      visit(token);
    }
    if (token.kind === 'template') {
      for (const value of token.values) {
        visitTokens(value.tokens, visit);
      }
    }
  }
}

/**
 * Only slash literals can change token boundaries when the same text is parsed in a new context.
 */
export function regexTokensIn(tokens: readonly Token[]): readonly RegexToken[] {
  const regexes: RegexToken[] = [];
  visitTokens(tokens, (token) => {
    if (token.kind === 'regex') {
      regexes.push(token);
    }
  });
  return regexes;
}
