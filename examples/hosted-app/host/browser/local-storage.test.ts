/** A browser's store (local-storage.ts) reads no snapshot of another build, nor of another person. */

import { describe, expect, it } from 'vitest';
import type { Build } from '../build/build.ts';
import { MemoryStorage } from '../host.test-kit.ts';
import { localStorageStore } from './local-storage.ts';

/** A build that is only a hash, all the store reads of it. */
const built = (hash: string) => ({ program: { compiled: { hash } } }) as unknown as Build;

describe("a browser's store", () => {
  it('reads no snapshot of other builds, and none of another person', () => {
    const storage = new MemoryStorage();
    localStorageStore(storage, [built('one')], 'sara').writeSnapshots(new Map([['v', 'snapshot']]));
    expect([
      localStorageStore(storage, [built('one')], 'sara').readSnapshot('v'),
      localStorageStore(storage, [built('two')], 'sara').instances(),
      localStorageStore(storage, [built('one')], 'omid').instances(),
    ]).toEqual(['snapshot', [], []]);
  });
});
