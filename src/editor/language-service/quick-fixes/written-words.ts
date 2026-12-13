/**
 * Fixes for parameter words written where they don't belong (§6.1, §6.4): a word repeated, words
 * on a rest parameter or before something other than a parameter or a function type's item, and
 * words on a `&` parameter. Each diagnostic spans exactly the words to drop, so the fix removes
 * them with the spaces after them, leaving the parameter as if they were never written.
 */

import { leadingSpaceCount } from '../../../foundation/text/line-map.ts';
import type { Fix } from './quick-fix.ts';

export const removeWrittenWords: Fix<readonly unknown[]> = (_, { span }, { tree }) => {
  const { text } = tree.source;
  const end = span.end + leadingSpaceCount(text.slice(span.end));
  return [
    {
      kind: 'edits',
      title: `Remove '${text.slice(span.start, span.end)}'`,
      edits: [{ span: { start: span.start, end }, text: '' }],
    },
  ];
};
