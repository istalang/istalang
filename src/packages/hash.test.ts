/**
 * The content hash's framing (proposal 18, Vendoring): file sets that differ only in where one
 * file ends and the next begins hash apart, and the order files are given in doesn't matter. The
 * vendor folder follows from the lock entry.
 */

import { createHash } from 'node:crypto';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { manifest } from './graph/packages.test-kit.ts';
import { contentHash, type PackageFile, packageFolderOf } from './hash.ts';
import type { PinnedGit } from './lock.ts';

const lowercaseSha256 = /^[0-9a-f]{64}$/u;

const file = (path: string, text: string): PackageFile => ({ path, bytes: utf8ToBytes(text) });

describe('contentHash', () => {
  it('keeps apart file sets whose bytes run together alike', () => {
    expect(contentHash([file('a', 'bc')])).not.toBe(contentHash([file('ab', 'c')]));
    expect(contentHash([file('a', '1'), file('b', '')])).not.toBe(contentHash([file('a', '1b')]));
    expect(contentHash([file('a', '')])).not.toBe(contentHash([]));
  });

  it('depends on the files, not the order they are given in', () => {
    const files = fc.uniqueArray(fc.tuple(fc.string({ minLength: 1 }), fc.string()), {
      selector: ([path]) => path,
    });
    fc.assert(
      fc.property(files, (pairs) => {
        const given = pairs.map(([path, text]) => file(path, text));
        expect(contentHash(given.toReversed())).toBe(contentHash(given));
      }),
    );
  });

  it('is the sha256 of each file as path, NUL, decimal length, NUL, bytes, in byte order of paths', () => {
    const reference = (files: readonly PackageFile[]) => {
      const hash = createHash('sha256');
      for (const { path, bytes } of files.toSorted((a, b) =>
        Buffer.compare(Buffer.from(a.path), Buffer.from(b.path)),
      )) {
        hash.update(Buffer.concat([Buffer.from(`${path}\0${bytes.length}\0`), bytes]));
      }
      return hash.digest('hex');
    };
    // U+FF5E sorts before U+1F600 by UTF-8 bytes, after it by UTF-16 code units.
    const astral = [
      file('\u{1F600}', 'x'),
      file('\uFF5E', 'y'),
      file('Z', ''),
      file('a/b', '0123456789'),
    ];
    expect(contentHash(astral)).toBe(reference(astral));
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.tuple(fc.string({ unit: 'binary-ascii', minLength: 1 }), fc.string()), {
          selector: ([path]) => path,
        }),
        (pairs) => {
          const files = pairs.map(([path, text]) => file(path, text));
          expect(contentHash(files)).toBe(reference(files));
        },
      ),
    );
  });

  it('is lowercase sha256 hex', () => {
    expect(contentHash([file('package.ista', 'x')])).toMatch(lowercaseSha256);
  });
});

describe('packageFolderOf', () => {
  it("names a fetched copy's folder by name, version and the start of the hash", () => {
    const { name, version } = manifest('github.com/owner/forms', '1.4.0');
    const source: PinnedGit = {
      kind: 'git',
      url: 'u',
      ref: 'r',
      dir: '',
      commit: 'c',
      hash: '0123456789abcdef',
    };
    expect(packageFolderOf({ name, version, source })).toBe(
      'vendor/github.com/owner/forms@1.4.0-01234567',
    );
  });

  it("names a root folder package's folder where it lies", () => {
    const { name, version } = manifest('github.com/owner/forms', '1.4.0');
    expect(packageFolderOf({ name, version, source: { kind: 'path', dir: '../shared' } })).toBe(
      '../shared',
    );
  });
});
