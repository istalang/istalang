/**
 * What standing entries cost and keep, beyond answering as entries computed afresh
 * (entries.test.ts): an input is compared once a revision, one no longer there to read isn't read,
 * and a key's notes are read once whichever revision made the entries under it.
 */

import { describe, expect, it } from 'vitest';
import { Entries, type EntryTable } from './index.ts';

const keys = [0, 1, 2, 3];

describe('unchanged entries', () => {
  it('compare an input once a revision, however many entries read it', () => {
    let compared = 0;
    const revision = (previous?: Entries<string>) => {
      const entries = new Entries<string>({ previous });
      const shared = entries.input({
        name: 'shared',
        read: () => ['shared'],
        equal: () => {
          compared += 1;
          return true;
        },
      });
      const table = entries.table<number, string>({
        name: 'readers',
        compute: (key) => `${shared()} ${key}`,
      });
      return { entries, answers: keys.map((key) => table.get(key)) };
    };
    const first = revision();
    const second = revision(first.entries);
    expect(second.answers).toEqual(first.answers);
    expect(compared).toBe(1);
  });

  it('read no input past one that changed', () => {
    const revision = (names: readonly string[], previous?: Entries<string>) => {
      const read: string[] = [];
      const entries = new Entries<string>({ previous });
      const listed = entries.input({ name: 'names', read: () => names.join() });
      const lengthOf = entries.input({
        name: 'length',
        read: (name: string) => {
          read.push(name);
          return name.length;
        },
      });
      const total = entries.table<'total', number>({
        name: 'total',
        compute: () =>
          listed()
            .split(',')
            .reduce((sum, name) => sum + lengthOf(name), 0),
      });
      return { entries, total: total.get('total'), read };
    };
    const first = revision(['gone', 'kept']);
    const second = revision(['kept'], first.entries);
    expect(second.total).toBe(4);
    expect(second.read).toEqual(['kept']);
  });

  it("read a key's notes once, its readers held by an older revision than its entry", () => {
    const revision = (label: string, previous?: Entries<string>) => {
      const entries = new Entries<string>({ previous });
      const labelled = entries.input({ name: 'label', read: () => label });
      const leaf: EntryTable<string, 'leaf', void> = entries.table<'leaf', void>({
        name: 'leaf',
        compute: () => entries.note(labelled()),
      });
      const left = entries.table<'left', void>({ name: 'left', compute: () => leaf.get('leaf') });
      const top = entries.table<'top', void>({
        name: 'top',
        compute: () => {
          leaf.get('leaf');
          left.get('left');
        },
      });
      return { entries, leaf, left, top };
    };
    const oldest = revision('one');
    oldest.left.get('left');
    // Asked for its own `leaf`, which changed, never for `left`, which the oldest's `leaf` is under.
    const between = revision('two', oldest.entries);
    between.leaf.get('leaf');
    const newest = revision('one', between.entries);
    newest.top.get('top');
    expect(newest.top.notesFrom('top')).toEqual(['one']);
  });
});
