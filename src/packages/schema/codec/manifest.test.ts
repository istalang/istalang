/**
 * A manifest written by `manifestText` reads back as itself, every field and kind of source
 * included, and leaves out what is at its default: the encoder and the decoder are one schema.
 */

import { describe, expect, it } from 'vitest';
import { formatText } from '../../../formatter/format.ts';
import { manifestFileName } from '../../../project/package-root.ts';
import { readManifest } from '../../../project/packages/manifests.ts';
import { tempProject } from '../../../project/project.test-kit.ts';
import { key, manifest } from '../../graph/packages.test-kit.ts';
import type { Manifest } from '../../manifest.ts';
import { manifestText } from './manifest.ts';

/** `written` read back from a project on disk. */
function readBack(written: string) {
  const root = tempProject({ [manifestFileName]: written, 'main.ista': 'fn main() -> Int: 1\n' });
  return readManifest(root);
}

/** The fields a manifest leaves at their defaults. */
const defaultedFields = /description|authors|keywords|homepage|programs|links/u;

describe('a manifest written from values', () => {
  it('reads back as those values, every field and kind of source', () => {
    const full: Manifest = {
      ...manifest('github.com/acme/app', '1.2.3'),
      ista: '*',
      description: 'An app',
      authors: ['A', 'B'],
      keywords: ['forms'],
      homepage: 'https://example.com',
      programs: new Map([
        ['main', { main: '/pkg/main', hosts: [] }],
        ['migrate', { main: '/pkg/main', hosts: ['/pkg/host.ts', '/lib/forms/host/db.mjs'] }],
      ]),
      links: new Map([
        [key('/lib/forms'), { kind: 'git', url: 'github.com/o/forms', ref: 'v1', dir: 'sub' }],
        [key('/lib/plain'), { kind: 'git', url: 'github.com/o/plain', ref: 'main', dir: '' }],
        [key('/mono/shared'), { kind: 'path', dir: '../shared' }],
        [key('/lib/plain:/lib/forms'), { kind: 'symlink', path: key('/lib/forms') }],
      ]),
    };
    const written = manifestText(full);
    expect(formatText(written)).toBe(written);
    const read = readBack(written);
    expect(read.kind === 'read' ? read.value : read).toEqual(full);
  });

  it('leaves out every field at its default', () => {
    const written = manifestText({ ...manifest('github.com/acme/app', '0.1.0'), ista: '*' });
    expect(written).not.toMatch(defaultedFields);
    const read = readBack(written);
    expect(read.kind).toBe('read');
  });
});
