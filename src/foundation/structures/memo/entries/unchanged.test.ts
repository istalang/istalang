/**
 * What standing entries cost and keep, beyond answering as entries computed afresh
 * (entries.test.ts): an input is compared once a revision, one no longer there to
 * read isn't read, and a key's notes are read once whichever revision made the entries under it.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Entries, type EntryTable } from './index.ts';

const keys = [0, 1, 2, 3];

/** A node of a random graph: its label, what it reads (later nodes only), and what it answers. */
interface Node {
  readonly label: string;
  readonly reads: readonly number[];
  /** Everything read, or only its length, or the notes reached: what cuts a change off, or doesn't. */
  readonly answers: 'all' | 'length' | 'notes';
}

const size = 6;
const nodes = fc.array(
  fc.record({
    label: fc.constantFrom('a', 'b'),
    reads: fc.array(fc.nat(size - 1), { maxLength: 3 }),
    answers: fc.constantFrom<Node['answers']>('all', 'length', 'notes'),
  }),
  { minLength: size, maxLength: size },
);

/** An edit: the earlier revision it is made from, the node it changes, and the nodes asked after. */
const steps = fc.array(
  fc.record({
    base: fc.nat(),
    at: fc.nat(size - 1),
    label: fc.constantFrom('a', 'b'),
    asked: fc.subarray([0, 1, 2, 3, 4, 5]),
  }),
  { minLength: 2, maxLength: 5 },
);

function graphRevision(graph: readonly Node[], previous?: Entries<string>) {
  const entries = new Entries<string>({ previous });
  const nodeAt = entries.input({ name: 'node', read: (at: number) => graph[at] });
  const table: EntryTable<string, number, string> = entries.table<number, string>({
    name: 'answers',
    compute: (at) => {
      const node = nodeAt(at);
      entries.note(`${at}${node?.label}`);
      const read = (node?.reads ?? []).filter((each) => each > at).map((each) => table.get(each));
      const all = `${node?.label}(${read.join()})`;
      if (node?.answers === 'notes') {
        return entries.notesReached().join();
      }
      return node?.answers === 'length' ? `${all.length}` : all;
    },
  });
  return { entries, table, graph };
}

describe('unchanged entries', () => {
  it('compare an input once a revision, and read it once more to compute, however many read it', () => {
    let compared = 0;
    let read = 0;
    const revision = (previous?: Entries<string>, asked = keys) => {
      const entries = new Entries<string>({ previous });
      const shared = entries.input({
        name: 'shared',
        read: () => {
          read += 1;
          return ['shared'];
        },
        equal: () => {
          compared += 1;
          return true;
        },
      });
      const table = entries.table<number, string>({
        name: 'readers',
        compute: (key) => `${shared()} ${key}`,
      });
      return { entries, answers: asked.map((key) => table.get(key)) };
    };
    const first = revision();
    const second = revision(first.entries, [...keys, 4]);
    expect(second.answers.slice(0, keys.length)).toEqual(first.answers);
    expect(compared).toBe(1);
    // For the first revision, to compare, and to compute the key the first wasn't asked for.
    expect(read).toBe(3);
  });

  it('compare an input once in each of two revisions made from one and asked by turns', () => {
    const inputs = [0, 1, 2, 3, 4];
    let compared = 0;
    const revision = (previous?: Entries<string>) => {
      const entries = new Entries<string>({ previous });
      const input = entries.input({
        name: 'input',
        read: (at: number) => at,
        equal: (first, second) => {
          compared += 1;
          return first === second;
        },
      });
      const shared = entries.table<'shared', number>({
        name: 'shared',
        compute: () => inputs.reduce((sum, at) => sum + input(at), 0),
      });
      const readers = entries.table<number, number>({
        name: 'readers',
        compute: (key) => shared.get('shared') + key,
      });
      return { entries, readers };
    };
    const base = revision();
    const answers = keys.map((key) => base.readers.get(key));
    const revisions = [revision(base.entries), revision(base.entries)];
    const byTurns = keys.map((key) => revisions.map(({ readers }) => readers.get(key)));
    expect(byTurns).toEqual(answers.map((answer) => [answer, answer]));
    expect(compared).toBe(revisions.length * inputs.length);
  });

  it('read nothing of what a revision lacks, and compute again what read it', () => {
    const revision = (texts: ReadonlyMap<string, string>, previous?: Entries<string>) => {
      const entries = new Entries<string>({ previous });
      const textOf = entries.input({
        name: 'text of',
        read: (name: string) => {
          const text = texts.get(name);
          if (text === undefined) {
            throw new Error(`${name} isn't there.`);
          }
          return text;
        },
        isThere: (name) => texts.has(name),
      });
      const table = entries.table<'all', string>({
        name: 'texts',
        compute: () => [...texts.keys()].map(textOf).join(),
      });
      // One entry of a name each, asked for by an entry reading them all: the name is what is gone.
      const lengths = entries.table<string, number>({
        name: 'lengths',
        compute: (name) => textOf(name).length,
      });
      const names = entries.input({ name: 'names', read: () => [...texts.keys()].join() });
      const total = entries.table<'total', number>({
        name: 'total',
        compute: () => {
          const sum = [...texts.keys()].reduce((so, name) => so + lengths.get(name), 0);
          return sum + names().length;
        },
      });
      return { entries, all: () => table.get('all'), total: () => total.get('total') };
    };
    const both = revision(
      new Map([
        ['gone', 'a'],
        ['kept', 'b'],
      ]),
    );
    expect(both.all()).toBe('a,b');
    expect(both.total()).toBe('gone,kept'.length + 2);
    const kept = revision(new Map([['kept', 'b']]), both.entries);
    expect(kept.all()).toBe('b');
    expect(kept.total()).toBe('kept'.length + 1);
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

  it('answer and note as computed afresh, over edits each made from any earlier revision', () => {
    fc.assert(
      fc.property(nodes, steps, (graph, edits) => {
        const revisions = [graphRevision(graph)];
        revisions[0]?.table.get(0);
        for (const { base, at, label, asked } of edits) {
          const from = revisions[base % revisions.length];
          const edited = (from?.graph ?? graph).map((node, index) =>
            index === at ? { ...node, label } : node,
          );
          const revision = graphRevision(edited, from?.entries);
          const fresh = graphRevision(edited);
          for (const key of asked) {
            expect(revision.table.get(key)).toBe(fresh.table.get(key));
            expect(revision.table.notesFrom(key)).toEqual(fresh.table.notesFrom(key));
          }
          revisions.push(revision);
        }
      }),
    );
  });
});
