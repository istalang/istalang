/**
 * The parameter words written where the type they stand on takes none (§6.1;
 * ../type/functions/words-taken.ts): on a declared function's parameter, a lambda's, or a function
 * type's item, each reported at the words alike, once the type they stand on is known.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import { parameterWords, type WordsWritten } from '../../../syntax/tokens/words/parameter-words.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type {
  ParameterWords,
  ReferenceType,
  WordedType,
} from '../../../syntax/types/passed-types.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { typeText } from '../text/type-text.ts';
import { wordsTakenBy } from '../type/functions/words-taken.ts';
import type { Type } from '../type/index.ts';
import { reportWritten, type Written } from './written.ts';

/** What is wrong with `words` written on a parameter, or an item, of `type`. */
export function misplacedWords(
  words: ParameterWords | undefined,
  type: Type,
): readonly Diagnostic<AnchoredSpan>[] {
  if (words === undefined || type.kind === 'error') {
    return [];
  }
  const takesEsc = wordsTakenBy(type) === 'esc';
  return wordsNotTaken(type, words).map((word) =>
    checkerDiagnostics.wordOnType(words.span, word, typeText(type), takesEsc),
  );
}

/** `type`, an item written `node` stands for, with the words it writes on it checked (the banner). */
export function withWordsChecked(
  written: Written,
  node: ReferenceType | WordedType,
  type: Type,
): Type {
  for (const misplaced of node.kind === 'WordedType' ? misplacedWords(node.words, type) : []) {
    reportWritten(written, misplaced);
  }
  return type;
}

/** The words of `written` a parameter of `type` may not write, in the order they print. */
function wordsNotTaken(type: Type, written: WordsWritten): readonly (keyof WordsWritten)[] {
  const taken = wordsTakenBy(type);
  return parameterWords.filter(
    (word) => written[word] && (taken === 'none' || (taken === 'esc' && word === 'mut')),
  );
}
