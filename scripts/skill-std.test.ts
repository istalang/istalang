/** The skill's std reference says what the std's sources say now. */

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { stdReference, stdReferencePath } from './skill-std.ts';

it('is what `npm run skill-std` writes', () => {
  expect(readFileSync(stdReferencePath, 'utf8')).toBe(stdReference());
});
