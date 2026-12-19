/**
 * The generated ista is committed (generate.ts): each file is what the generator writes from the
 * schemas now, and no generated file is left over from a component the catalog no longer holds.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { generated, HEADER } from './generate.ts';

const uikit = join(import.meta.dirname, '../..');

/** Every ista module below uikit/ that opens as a generated one. */
const generatedOnDisk = () =>
  readdirSync(uikit, { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.ista'))
    .filter((path) => readFileSync(join(uikit, path), 'utf8').startsWith(HEADER));

describe('the generated ista', () => {
  it.each(generated().map(({ path, text }) => [path, text]))(
    '%s is what its schema generates (npm run hosted-app:generate)',
    (path, text) => {
      expect(readFileSync(join(uikit, path), 'utf8')).toBe(text);
    },
  );

  it('has no file the generator no longer writes', () => {
    expect(generatedOnDisk().toSorted()).toEqual(
      generated()
        .map(({ path }) => path)
        .toSorted(),
    );
  });
});
