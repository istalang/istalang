/**
 * Asking whether an entry is running (`running`, `anyRunning`), and what that does to the answers
 * given meanwhile: each answer an entry gives while told an entry around it runs is not kept, so
 * asked again it is computed again, as it stands then; one still computing is met as any running
 * entry, a cycle answering its stand-in.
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
    // Taking `outer` over replays its read of `inner`, which computes again; that answer, given
    // while `outer` ran, is not kept, so `outer` computing again computes it once more.
    revision(first.entries).outer.get(0);
    expect(outerRunning).toEqual([true, true, true]);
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

  it('keep no answer an entry gave while told an entry around it is running', () => {
    const entries = new Entries<string>();
    const answers: string[] = [];
    const outer: EntryTable<string, number, number> = entries.table<number, number>({
      name: 'outer',
      compute: (key) => {
        answers.push(middle.get(key));
        return key;
      },
    });
    const middle: EntryTable<string, number, string> = entries.table<number, string>({
      name: 'middle',
      compute: (key) => inner.get(key),
    });
    const inner: EntryTable<string, number, string> = entries.table<number, string>({
      name: 'inner',
      compute: (key) => (outer.running(key) ? 'inside' : 'outside'),
    });
    outer.get(0);
    // Each answer told 'inside' held only while `outer` ran: asked after, both compute again.
    answers.push(middle.get(0), inner.get(0));
    expect(answers).toEqual(['inside', 'outside', 'outside']);
    expect(middle.computed(1)).toBeUndefined();
  });

  it('meet a volatile entry still computing as any running one, its stand-in', () => {
    const entries = new Entries<string>();
    const outer: EntryTable<string, number, string> = entries.table<number, string>({
      name: 'outer',
      compute: (key) => inner.get(key),
    });
    const inner: EntryTable<string, number, string> = entries.table<number, string>({
      name: 'inner',
      cyclic: { standIn: () => standIn },
      compute: (key) => (outer.running(key) ? `${inner.get(key)} inside` : 'outside'),
    });
    // `inner` reaches itself still computing: a cycle, so it answers its stand-in.
    expect(outer.get(0)).toBe(standIn);
    expect(inner.onCycle(0)).toBe(true);
    expect(outer.onCycle(0)).toBe(false);
  });
});
