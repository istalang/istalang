/** What an entry reads of the notes made under it (notes.ts), and what of them a later revision takes over. */

import { describe, expect, it } from 'vitest';
import { Entries } from './index.ts';

describe('the notes of entries', () => {
  it('compute an entry again when the notes it read changed, though no answer did', () => {
    const revisionOver = (note: string, previous?: Entries<string>) => {
      const entries = new Entries<string>({ previous });
      const input = entries.input({ name: 'note', read: () => note });
      const noting = entries.table<'noting', number>({
        name: 'noting',
        compute: () => {
          entries.note(input());
          return 0;
        },
      });
      const reading = entries.table<'reading', string>({
        name: 'reading',
        compute: () => {
          noting.get('noting');
          return entries.notesReached().join();
        },
      });
      return { entries, reading };
    };
    const first = revisionOver('one');
    expect(first.reading.get('reading')).toBe('one');
    expect(revisionOver('two', first.entries).reading.get('reading')).toBe('two');
  });

  it('are read as new once each, and again in a revision over changed ones', () => {
    const revisionOver = (texts: readonly string[], previous?: Entries<string>) => {
      const entries = new Entries<string>({ previous });
      const input = entries.input({ name: 'note', read: (at: number) => texts[at] ?? '' });
      const noting = entries.table<number, number>({
        name: 'noting',
        compute: (at) => {
          entries.note(input(at));
          return 0;
        },
      });
      const reading = entries.table<'reading', string>({
        name: 'reading',
        compute: () =>
          [0, 0, 1]
            .map((at) => {
              noting.get(at);
              return `[${entries.newNotesRead().join()}]`;
            })
            .join(''),
      });
      return { entries, reading };
    };
    const first = revisionOver(['a', 'b']);
    expect(first.reading.get('reading')).toBe('[a][][b]');
    const second = revisionOver(['a', 'c'], first.entries);
    expect(second.reading.get('reading')).toBe('[a][][c]');
    expect(revisionOver(['d', 'c'], second.entries).reading.get('reading')).toBe('[d][][c]');
  });

  it("keep a try's notes only where it is kept, and the notes of entries it read either way", () => {
    const entries = new Entries<string>();
    const inner = entries.table<number, number>({
      name: 'read by a try',
      compute: (key) => {
        entries.note(`inner ${key}`);
        return key;
      },
    });
    const outer = entries.table<number, number>({
      name: 'trying',
      compute: (key) => {
        const attempt = (kept: boolean) =>
          entries.tentatively(
            () => {
              entries.note(`try ${kept}`);
              return inner.get(key);
            },
            () => kept,
          );
        return attempt(false) + attempt(true);
      },
    });
    expect(outer.get(1)).toBe(2);
    expect(outer.notesFrom(1)).toEqual(['try true', 'inner 1']);
  });
});
