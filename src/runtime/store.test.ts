import { describe, expect, it } from 'vitest';
import { storeRemovingOne } from './store.test-kit.ts';
import { memoryStore } from './store.ts';

describe('a store in memory', () => {
  it('drops a removed instance and keeps the rest', () => {
    expect(storeRemovingOne(memoryStore())).toEqual({ kept: ['b'], removed: undefined });
  });
});
