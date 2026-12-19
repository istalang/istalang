/**
 * The generated ista is committed (generate.ts): each file is what the generator writes from the
 * schemas now, and no component but a hand-written one lacks its file.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { generated } from './generate.ts';

const uikit = join(import.meta.dirname, '..');

describe('the generated ista', () => {
  it.each(generated().map(({ path, text }) => [path, text]))(
    '%s is what its schema generates (npm run hosted-app:generate)',
    (path, text) => {
      expect(readFileSync(join(uikit, path), 'utf8')).toBe(text);
    },
  );
});
