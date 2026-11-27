/**
 * The canonical forms a manifest's name and version are built in (proposal 18, The schema): a
 * name is a Git address no climb hides in, a version semver in its one spelling.
 */

import { describe, expect, it } from 'vitest';
import { packageNameOf, versionOf } from './manifest.ts';

describe('packageNameOf', () => {
  it('takes a Git address with a dotted host, with or without a subfolder', () => {
    for (const name of [
      'github.com/owner/repo',
      'gitlab.example.org/a/b/sub/dir',
      'github.com/o-1/r_2.x',
    ]) {
      expect(packageNameOf(name), name).toBe(name);
    }
  });

  it('refuses short, hostless, climbing or odd names', () => {
    for (const name of [
      'owner/repo',
      'github/owner/repo',
      'github.com/owner',
      'github.com/../repo',
      'github.com/o/./r',
      'github.com/o/r/',
      'github.com/o r/x',
    ]) {
      expect(packageNameOf(name), name).toBeUndefined();
    }
  });
});

describe('versionOf', () => {
  it('takes semver in its canonical spelling only', () => {
    expect(versionOf('1.4.0')).toBe('1.4.0');
    expect(versionOf('1.4.0-beta.1')).toBe('1.4.0-beta.1');
    expect(versionOf('1.0.0+build.5')).toBe('1.0.0+build.5');
    expect(versionOf('1.0.0-rc.1+build.5')).toBe('1.0.0-rc.1+build.5');
    for (const version of ['v1.4.0', '1.4', ' 1.4.0', '=1.4.0', 'latest']) {
      expect(versionOf(version), version).toBeUndefined();
    }
  });
});
