import { describe, expect, it } from 'vitest';
import { type MapOf, ValueSemantics } from './index.ts';

type Plain = string | MapOf<Plain>;

/** Semantics over strings and maps that counts how often a value's shape is read, which each hash of a key does. */
function counting(): { values: ValueSemantics<Plain>; reads: () => number } {
  let reads = 0;
  const values = new ValueSemantics<Plain>({
    shapeOf: (value) => {
      reads += 1;
      return typeof value === 'string' ? { kind: 'primitive', value } : { kind: 'map', map: value };
    },
    sameHead: () => true,
    headKey: () => '',
  });
  return { values, reads: () => reads };
}

describe("a map's key table", () => {
  const keys = Array.from({ length: 50 }, (_, index) => `key ${index}`);

  it('survives the map changing in place, so a write and a lookup hash no other key', () => {
    const { values, reads } = counting();
    const map = values.mapOf(keys.map((key) => [key, 'before']));
    values.entryPosition(map, 'key 0');
    const before = reads();
    values.forget(map);
    values.setEntryInPlace(map, 'key 7', 'after');
    expect(values.entryValue(map, 'key 7')).toBe('after');
    expect(reads() - before).toBeLessThan(keys.length);
  });

  it('follows a deleted entry: every other key is still found', () => {
    const { values } = counting();
    const map = values.mapOf(keys.map((key) => [key, key]));
    values.entryPosition(map, 'key 0');
    values.deleteEntryInPlace(map, 'key 3');
    expect(values.entryPosition(map, 'key 3')).toBeUndefined();
    for (const key of keys.filter((other) => other !== 'key 3')) {
      expect(values.entryValue(map, key)).toBe(key);
    }
  });
});
