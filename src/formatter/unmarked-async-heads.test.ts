/**
 * Formatting an unmarked async head (§9.2): the mark parameter the parser gives it is written
 * nowhere, so the head prints as written, comments around it kept.
 */

import { expect, it } from 'vitest';
import { lines } from './format.test-kit.ts';
import { formatText } from './format.ts';

it('prints an unmarked async head as written, its implicit mark left out', () => {
  const text = lines(
    '# comment',
    'async fn f(): 1 # after',
    'async fn g(',
    '  # before',
    '  x: Int',
    '):',
    '  x',
    '',
    'async fn Box.of() -> Box: Box{}',
    'trait Fetches { async fn fetch(self: Self) -> Int }',
  );
  expect(formatText(text)).toBe(text);
});
