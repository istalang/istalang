/**
 * One result of a revision (index.ts) and the table it belongs to: what the entry read, in the
 * order it read it, with each answer; what it noted; and where it stands in Tarjan's search for
 * cycles. What an entry answers and what notes it reached are read off that record, here.
 */

import type { Equality } from '../../equality.ts';
import { unreachable } from '../../unreachable.ts';
import type { TupleSet } from './tuple-set.ts';

/** How a table's entries answer in a cycle. */
interface Cyclic<Key, Value, Context> {
  /**
   * What an entry answers while it computes, and for good once it is found in a cycle: made once
   * per entry, when first needed, in the entry that needs it, from its key and the context the key
   * was asked in (which the key decides).
   */
  readonly standIn: (key: Key, context: Context) => Value;
  /** Reports one member of a cycle, once, inside the member's own entry, asked in `context`. */
  readonly reportMember?: (key: Key, context: Context) => void;
}

/** One kind of result: how it is named, computed and compared, and how it answers in a cycle. */
export interface TableOptions<Key, Value, Context> {
  /** Unique among a revision's tables: a later revision finds this one's entries by it. */
  readonly name: string;
  readonly compute: (key: Key, context: Context) => Value;
  /** Whether an answer computed again equals the one before; identity unless given. */
  readonly equal?: Equality<Value>;
  readonly cyclic?: Cyclic<Key, Value, Context>;
}

export interface Table<Note> {
  readonly options: TableOptions<unknown, unknown, unknown>;
  readonly entries: Map<unknown, Entry<Note>>;
}

export interface Input {
  readonly read: (...args: readonly unknown[]) => unknown;
  readonly equal: Equality<unknown>;
}

export type Read<Note> =
  | { readonly kind: 'entry'; readonly entry: Entry<Note>; readonly answer: unknown }
  | {
      readonly kind: 'input';
      readonly input: string;
      readonly args: readonly unknown[];
      readonly answer: unknown;
    }
  | { readonly kind: 'notes'; readonly notes: readonly Note[] };

export interface Entry<Note> {
  readonly table: Table<Note>;
  readonly key: unknown;
  readonly context: unknown;
  madeStandIn?: { readonly value: unknown };
  value: unknown;
  running: boolean;
  /** The entries it read, for its notes and for Tarjan's. */
  readonly reads: Set<Entry<Note>>;
  /** Every read, in the order made, for a later revision to replay. */
  readonly log: Read<Note>[];
  /**
   * While it computes, the inputs it has read, so it logs each once: read again, one answers alike.
   */
  inputsRead: TupleSet | undefined;
  readonly notes: Note[];
  /** Tarjan's: the order the entry started in, and the lowest order it reached on the stack. */
  readonly order: number;
  lowest: number;
  /** Whether it is on Tarjan's stack: computing, or computed in a component not closed yet. */
  open: boolean;
  /** Whether something read it while it computed. */
  reachedRunning: boolean;
  /** Whether it lies on a cycle, so that it answers its table's stand-in. */
  member: boolean;
  /** The last walk of notes that reached it (`notesOfReads`), which counts its walks. */
  walk: number;
}

/** Whether `entry`, computing, reads the input of `read` (its name, then its arguments) first. */
export function readsFirst<Note>(entry: Entry<Note>, read: readonly unknown[]): boolean {
  return (entry.inputsRead ?? unreachable('An input was read by an entry not computing.')).add(
    read,
  );
}

/** Whether `entry`, done computing, lies on a cycle. */
export function isMember<Note>(entry: Entry<Note>): boolean {
  return entry.lowest < entry.order || entry.reachedRunning;
}

/**
 * What `entry` answers: its stand-in while it computes or once found in a cycle, else its value.
 */
export function answerOf<Note>(entry: Entry<Note>): unknown {
  if (!(entry.running || entry.member)) {
    return entry.value;
  }
  const standIn = entry.table.options.cyclic?.standIn;
  if (standIn !== undefined) {
    entry.madeStandIn ??= { value: standIn(entry.key, entry.context) };
    return entry.madeStandIn.value;
  }
  return entry.running
    ? unreachable(
        `An entry of '${entry.table.options.name}' was reached again while it computed, and the table has no stand-in.`,
      )
    : entry.value;
}

/** The notes of `entry` and of every entry it read, transitively, each entry once. */
export function notesFrom<Note>(entry: Entry<Note>): readonly Note[] {
  return [...entry.notes, ...notesOfReads(entry)];
}

/**
 * The notes of `entry` and of every entry it read, transitively, but for those of entries `walked`
 * holds, which it adds each entry it reaches to: walks sharing one set cost what one walk does.
 */
export function unwalkedNotes<Note>(entry: Entry<Note>, walked: WalkedEntries): readonly Note[] {
  const notes: Note[] = [];
  const pending = [entry];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (!walked.has(next)) {
      walked.add(next);
      notes.push(...next.notes);
      pending.push(...next.reads);
    }
  }
  return notes;
}

/** The entries walks sharing it have reached (`unwalkedNotes`). */
export type WalkedEntries = Set<object>;

/** How many walks of notes have started, each one's number stamped on the entries it reaches. */
let walks = 0;

/**
 * The notes of every entry `entry` read, transitively, each entry once, its own left out. An entry
 * reached is stamped with the walk's number rather than kept in a set: a walk reaches thousands of
 * entries, and a walk runs to its end before another starts.
 */
export function notesOfReads<Note>(entry: Entry<Note>): readonly Note[] {
  walks += 1;
  const walk = walks;
  entry.walk = walk;
  const pending = [...entry.reads];
  const notes: Note[] = [];
  for (const read of pending) {
    read.walk = walk;
  }
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    notes.push(...next.notes);
    for (const read of next.reads) {
      if (read.walk !== walk) {
        read.walk = walk;
        pending.push(read);
      }
    }
  }
  return notes;
}
