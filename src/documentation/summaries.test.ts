/** A documentation's first sentence, and the rest. */

import { expect, it } from 'vitest';
import { summarized } from './summaries.ts';

it.each([
  ['Prices orders.', 'Prices orders.', ''],
  [
    'Waits,\n  for `1.5h` or less. Then goes on.\n\nMore.',
    'Waits, for `1.5h` or less.',
    'Then goes on.\n\nMore.',
  ],
  ['No sentence ends here', undefined, 'No sentence ends here'],
  ['A title\n\nA sentence.', undefined, 'A title\n\nA sentence.'],
  [undefined, undefined, ''],
])('summarizes %j', (doc, summary, details) => {
  expect(summarized(doc)).toEqual({ summary, details });
});
