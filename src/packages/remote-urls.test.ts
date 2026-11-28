/**
 * A remote URL's three forms, read alike for the URL `git` is given and the name it gives.
 */

import { describe, expect, it } from 'vitest';
import { fetchedUrlOf, packageNameOfRemote } from './remote-urls.ts';

describe('remote URLs', () => {
  it('are fetched as written with a scheme or scp-like, else over HTTPS', () => {
    expect(fetchedUrlOf('https://github.com/o/r')).toBe('https://github.com/o/r');
    expect(fetchedUrlOf('file:///tmp/r')).toBe('file:///tmp/r');
    expect(fetchedUrlOf('git@github.com:o/r')).toBe('git@github.com:o/r');
    expect(fetchedUrlOf('github.com/o/r')).toBe('https://github.com/o/r');
  });

  it('name a package by host and path, without a scheme, a user or .git', () => {
    for (const url of [
      'https://github.com/o/r.git',
      'ssh://git@github.com/o/r',
      'git@github.com:o/r.git',
      'github.com/o/r/',
    ]) {
      expect(packageNameOfRemote(url)).toBe('github.com/o/r');
    }
    expect(packageNameOfRemote('file:///tmp/r')).toBeUndefined();
  });
});
