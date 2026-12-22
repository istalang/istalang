/**
 * How long a text is to a model, by one public tokenizer, `o200k_base`: neither model's own, whose counts
 * differ by some percent, but the same on every machine, so a limit on the skill can be held to.
 */

import { countTokens } from 'gpt-tokenizer/encoding/o200k_base';

export function tokensOf(text: string): number {
  return countTokens(text);
}
