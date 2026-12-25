/**
 * What a table says its entries ask for first is produced before them, deepest first: a chain of
 * entries of runtime size computes, and is taken over, without the host's stack; each entry logs
 * only what it read itself; and answers are those of a table saying nothing, cycles included.
 */

import { describe, expect, it } from 'vitest';
import { Entries, type EntryTable } from './index.ts';

const size = 30_000;

/** A revision whose `sums` add each number's `input` to the sum of the next, up to `size`. */
function revisionOf(input: (key: number) => number, previous?: Entries<string>) {
  const entries = new Entries<string>({ previous });
  const computed: number[] = [];
  const read = entries.input({ name: 'input', read: input });
  const sums: EntryTable<string, number, number> = entries.table<number, number>({
    name: 'sums',
    compute: (key) => {
      computed.push(key);
      entries.note(`sum ${key}`);
      return read(key) + (key + 1 < size ? sums.get(key + 1) : 0);
    },
    askedFirst: (key) => (key + 1 < size ? [{ key: key + 1, context: undefined }] : []),
  });
  return { entries, sums, computed };
}

describe('entries asked for first', () => {
  it('compute a chain of runtime size from its end, each once', () => {
    const { sums, computed } = revisionOf(() => 1);
    expect(sums.get(0)).toBe(size);
    expect(computed).toEqual(Array.from({ length: size }, (_, index) => size - 1 - index));
  });

  it('are read only by the entry that asks for them itself', () => {
    const { entries, sums } = revisionOf(() => 1);
    const top: EntryTable<string, string, number> = entries.table<string, number>({
      name: 'top',
      compute: () => sums.get(size - 3),
    });
    top.get('top');
    // The notes of what `top` read, and of what that read: nothing a walk produced beside them.
    expect(top.notesFrom('top')).toEqual([`sum ${size - 3}`, `sum ${size - 2}`, `sum ${size - 1}`]);
  });

  it('are taken over along the chain, the changed end computed again and no more', () => {
    let last = 1;
    const input = (key: number) => (key === size - 1 ? last : 1);
    const first = revisionOf(input);
    first.sums.get(0);
    last = 5;
    const second = revisionOf(input, first.entries);
    expect(second.sums.get(0)).toBe(size + 4);
    // Every sum above the changed input changed with it; none was computed inside another.
    expect(second.computed).toHaveLength(size);
    expect(second.computed[0]).toBe(size - 1);
  });

  it('answer on a cycle as a table saying nothing does', () => {
    const answers = (says: boolean) => {
      const entries = new Entries<string>();
      const ring: EntryTable<string, number, string> = entries.table<number, string>({
        name: 'ring',
        compute: (key) => `${key}>${ring.get((key + 1) % 3)}`,
        cyclic: { standIn: (key) => `cut ${key}` },
        ...(says
          ? { askedFirst: (key: number) => [{ key: (key + 1) % 3, context: undefined }] }
          : {}),
      });
      return [ring.get(0), ring.get(1), ring.get(2), ring.onCycle(0)];
    };
    expect(answers(true)).toEqual(answers(false));
  });
});
