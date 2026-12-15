import fc from 'fast-check';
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

describe('what a walk costs', () => {
  it('is told to a charging view, per part compared and per unit of a string key hashed', () => {
    const { values } = counting();
    const spent: number[] = [];
    const charged = values.charging((steps) => spent.push(steps));
    const key = 'k'.repeat(1000);
    const map = charged.mapOf([[key, 'value']]);
    spent.length = 0;
    expect(charged.entryValue(map, key)).toBe('value');
    expect(spent.reduce((total, steps) => total + steps, 0)).toBeGreaterThanOrEqual(1000);
    spent.length = 0;
    expect(charged.equal(map, charged.mapOf([[key, 'value']]))).toBe(true);
    expect(spent.reduce((total, steps) => total + steps, 0)).toBeGreaterThan(0);
  });

  it("shares the program's tables, so a charging view hashes no key the program hashed", () => {
    const { values, reads } = counting();
    const map = values.mapOf(Array.from({ length: 50 }, (_, index) => [`key ${index}`, '1']));
    values.entryPosition(map, 'key 0');
    const before = reads();
    values.entryPosition(map, 'key 0');
    const plain = reads() - before;
    values.charging(() => undefined).entryPosition(map, 'key 0');
    expect(reads() - before - plain).toBe(plain);
  });

  it('is the same whether a run remembered the hashes or reads its values back fresh', () => {
    const plain: fc.Arbitrary<Plain> = fc.letrec<{ value: Plain }>((tie) => ({
      value: fc.oneof(
        { depthSize: 'small', withCrossShrink: true },
        fc.string({ maxLength: 8 }),
        fc
          .array(fc.tuple(fc.string({ maxLength: 4 }), tie('value')), { maxLength: 3 })
          .map((entries): Plain => ({ kind: 'map', entries })),
      ),
    })).value;
    fc.assert(
      fc.property(
        fc.array(fc.tuple(plain, fc.string()), { maxLength: 6 }),
        plain,
        (entries, key) => {
          /** What looking `key` up in a map of `entries` spends on semantics remembering `warm`'s hashes or none. */
          const lookup = (warm: boolean) => {
            const { values } = counting();
            const map = values.mapOf(entries);
            if (warm) {
              values.entryPosition(map, key);
            }
            let spent = 0;
            values
              .charging((steps) => {
                spent += steps;
              })
              .entryPosition(map, key);
            return spent;
          };
          expect(lookup(true)).toBe(lookup(false));
        },
      ),
    );
  });
});
