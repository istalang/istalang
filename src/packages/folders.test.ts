/**
 * Package folders in their normal form: joined, simplified, and refused where they can't stand.
 */

import { describe, expect, it } from 'vitest';
import { joinedFolder, repositoryFolderOf } from './folders.ts';

describe('folders', () => {
  it('join and simplify, keeping a climb out of the base', () => {
    expect(joinedFolder('app', '../shared')).toBe('shared');
    expect(joinedFolder('', './a/./b/')).toBe('a/b');
    expect(joinedFolder('', '../shared')).toBe('../shared');
    expect(joinedFolder('a', '../../b')).toBe('../b');
    expect(joinedFolder('', '')).toBe('');
  });

  it('refuse an absolute folder or an empty segment', () => {
    expect(joinedFolder('', '/etc')).toBeUndefined();
    expect(joinedFolder('', 'a//b')).toBeUndefined();
    expect(joinedFolder('', '/')).toBeUndefined();
  });

  it('stay inside a repository', () => {
    expect(repositoryFolderOf('packages/forms')).toBe('packages/forms');
    expect(repositoryFolderOf('a/../b')).toBe('b');
    expect(repositoryFolderOf('..')).toBeUndefined();
    expect(repositoryFolderOf('a/../../b')).toBeUndefined();
  });
});
