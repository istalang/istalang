import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { storeRemovingOne } from '../runtime/store.test-kit.ts';
import { directoryStore } from './directory-store.ts';

const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('a store in a directory', () => {
  it('drops a removed instance and keeps the rest', () => {
    const directory = mkdtempSync(join(tmpdir(), 'ista-store-'));
    directories.push(directory);
    expect(storeRemovingOne(directoryStore(directory))).toEqual({
      kept: ['b'],
      removed: undefined,
    });
  });
});
