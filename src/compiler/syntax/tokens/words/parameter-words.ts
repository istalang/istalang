/**
 * The words a by-value parameter writes before its name, or a function type's item before its type
 * (§6.1, §6.4): `mut`, the callee may change the argument's own value, and `esc`, it may keep it
 * after the call. They are independent, so a parameter writes either, both or neither, in any
 * order, and prints them in this list's. Both are contextual: a name anywhere else, a parameter
 * named `mut` included.
 */

import type { ContextualWord } from './keywords.ts';

export const parameterWords = ['mut', 'esc'] as const satisfies readonly ContextualWord[];

/** Whether `word` is a parameter word wherever it stands. */
export function isParameterWord(word: string): boolean {
  return (parameterWords as readonly string[]).includes(word);
}

/** Which words a parameter writes: whether it may change its argument, and whether keep it. */
export interface WordsWritten {
  readonly mut: boolean;
  readonly esc: boolean;
}

/** `words` as a parameter prints them, in this list's order, each followed by a space. */
export function parameterWordsText(words: WordsWritten): string {
  return parameterWords.map((word) => (words[word] ? `${word} ` : '')).join('');
}
