/**
 * Link keys and copy paths against proposal 18's Identity: mounts normalized at construction, the
 * fixed roots refused, and a nested mount spelled with `:` so a package's own folder never reads as
 * one of its mounts.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { key } from '../../../packages/graph/packages.test-kit.ts';
import {
  type CopyPath,
  copyAt,
  copyIn,
  isBelow,
  keyAt,
  linkKeyOf,
  mountsOf,
  rootCopy,
} from './package-paths.ts';

const segment = fc.stringMatching(/^[A-Za-z0-9_-]{1,8}$/u);
const mountText = fc
  .tuple(segment, segment)
  .filter(([root]) => !['std', 'pkg', 'ista'].includes(root))
  .map(([root, name]) => `/${root}/${name}`);

describe('link keys', () => {
  it('drop a trailing slash on each mount, so equal keys are equal strings', () => {
    fc.assert(
      fc.property(fc.array(mountText, { minLength: 1, maxLength: 4 }), (mounts) => {
        const plain = linkKeyOf(mounts.join(':'));
        const slashed = linkKeyOf(mounts.map((mount) => `${mount}/`).join(':'));
        expect(slashed).toEqual(plain);
        expect(plain.kind).toBe('key');
      }),
    );
  });

  it('refuse what is no chain of two-segment mounts', () => {
    for (const text of [
      '',
      'lib/forms',
      '/lib',
      '/lib/forms/form',
      '/lib/a b',
      '/lib/a:',
      '/lib//a',
      '/lib/a::/lib/b',
    ]) {
      expect(linkKeyOf(text).kind, text).toBe('malformed');
    }
  });

  it('refuse a mount under a fixed root', () => {
    for (const text of ['/std/json', '/pkg/x', '/ista/x', '/lib/a:/std/b']) {
      expect(linkKeyOf(text).kind, text).toBe('reservedRoot');
    }
  });
});

describe('copy paths', () => {
  it('nest a mount under its parent with `:`, never as a folder', () => {
    const router = copyIn(rootCopy, mountsOf(key('/lib/router'))[0] ?? expect.unreachable());
    const forms = copyIn(router, mountsOf(key('/lib/forms'))[0] ?? expect.unreachable());
    expect(router).toBe('/lib/router');
    expect(forms).toBe('/lib/router:/lib/forms');
    expect(forms).not.toBe('/lib/router/lib/forms');
    expect(copyAt(key('/lib/router:/lib/forms'))).toBe(forms);
    expect(keyAt(forms)).toBe(key('/lib/router:/lib/forms'));
    expect(mountsOf(forms)).toEqual(['/lib/router', '/lib/forms']);
  });

  it('place every copy below the root and its ancestors, the std below none', () => {
    const deep = copyAt(key('/lib/a:/lib/b:/lib/c'));
    expect(isBelow(deep, rootCopy)).toBe(true);
    expect(isBelow(deep, copyAt(key('/lib/a')))).toBe(true);
    expect(isBelow(deep, copyAt(key('/lib/a:/lib/b')))).toBe(true);
    expect(isBelow(deep, deep)).toBe(false);
    expect(isBelow(copyAt(key('/lib/ab')), copyAt(key('/lib/a')))).toBe(false);
    expect(isBelow('/std' as CopyPath, rootCopy)).toBe(false);
    expect(mountsOf(rootCopy)).toEqual([]);
  });
});
