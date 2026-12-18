/**
 * Asking whether an entry is running (`running`, `anyRunning`), while it computes and while it is
 * taken over, and whether one done lies on a cycle (`onCycle`).
 */

import { describe, expect, it } from 'vitest';
import { Entries, type EntryTable } from './index.ts';

const standIn = 'stand-in';

describe('entries running', () => {
  it('say an entry is running while it computes and while it is taken over, and not after', () => {
    const outerRunning: boolean[] = [];
    let value = 0;
    const revision = (previous?: Entries<string>) => {
      const entries = new Entries<string>({ previous });
      const read = entries.input({ name: 'value', read: () => value });
      const outer: EntryTable<string, number, number> = entries.table<number, number>({
        name: 'outer',
        compute: (key) => inner.get(key),
      });
      const inner: EntryTable<string, number, number> = entries.table<number, number>({
        name: 'inner',
        compute: (key) => {
          outerRunning.push(outer.running(key));
          return read();
        },
      });
      return { entries, outer };
    };
    const first = revision();
    first.outer.get(0);
    value = 1;
    // Taking `outer` over replays its read of `inner`, which computes again.
    revision(first.entries).outer.get(0);
    expect(outerRunning).toEqual([true, true]);
    expect(first.outer.running(0)).toBe(false);
  });

  it("say whether any of a table's entries is running, whichever key", () => {
    const entries = new Entries<string>();
    const seen: boolean[] = [];
    const outer: EntryTable<string, number, number> = entries.table<number, number>({
      name: 'outer',
      compute: (key) => inner.get(key + 1),
    });
    const inner: EntryTable<string, number, number> = entries.table<number, number>({
      name: 'inner',
      compute: (key) => {
        seen.push(outer.anyRunning(), inner.anyRunning());
        return key;
      },
    });
    inner.get(5);
    outer.get(0);
    expect(seen).toEqual([false, true, true, true]);
    expect(outer.anyRunning()).toBe(false);
  });

  it('say a key lies on a cycle once its entry is done, its reader too', () => {
    const entries = new Entries<string>();
    const outer: EntryTable<string, number, string> = entries.table<number, string>({
      name: 'outer',
      compute: (key) => inner.get(key),
    });
    const inner: EntryTable<string, number, string> = entries.table<number, string>({
      name: 'inner',
      cyclic: { standIn: () => standIn },
      compute: (key) => `${inner.get(key)} inside`,
    });
    expect(outer.get(0)).toBe(standIn);
    expect(inner.onCycle(0)).toBe(true);
    expect(outer.onCycle(0)).toBe(false);
  });
});
