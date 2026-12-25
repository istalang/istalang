/**
 * One result of a revision (index.ts) and the table it belongs to: what the entry read, in the
 * order it read it, with each answer; what it noted; and where it stands in Tarjan's search for
 * cycles. What an entry answers is read off that record here, the notes it reached in notes.ts.
 */

import type { Equality } from '../../equality.ts';
import { unreachable } from '../../unreachable.ts';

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
  /**
   * The entries of this table `key`'s is sure to ask for while it computes, which a revision then
   * produces before it, deepest first (index.ts), so a chain of them as long as a program writes it
   * is no deeper on the host's stack than one of them. Only those it is sure to ask for: one
   * produced for nothing may reach a running entry nothing else would have, which then answers
   * its stand-in.
   */
  readonly askedFirst?: (key: Key, context: Context) => readonly Asked<Key, Context>[];
}

/** An entry asked for: its key, with the context the key is asked in. */
export interface Asked<Key, Context> {
  readonly key: Key;
  readonly context: Context;
}

export interface Table<Note> {
  readonly options: TableOptions<unknown, unknown, unknown>;
  readonly entries: Map<unknown, Entry<Note>>;
  /** The keys whose entries are having what they ask for first produced now (`askedFirst`). */
  readonly askingFirst: Set<unknown>;
}

/**
 * What a revision last found of an entry or an input read: whether it answers there as it did
 * (unchanged.ts). It is stamped here with the revision's number, not kept in a map: an edit judges
 * hundreds of thousands, and a map of them cost more than judging.
 */
interface Judged {
  /** The number of the revision that judged it last; 0 before any. */
  judgedBy: number;
  isAlike: boolean;
}

/** An input's answer to some arguments: one object a revision, logged by every entry it computes. */
export interface InputRead extends Judged {
  readonly kind: 'input';
  readonly input: string;
  readonly args: readonly unknown[];
  readonly answer: unknown;
}

export type Read<Note> =
  | { readonly kind: 'entry'; readonly entry: Entry<Note>; readonly answer: unknown }
  | InputRead
  | { readonly kind: 'notes'; readonly notes: readonly Note[] }
  | { readonly kind: 'newNotes'; readonly notes: readonly Note[] };

export interface Entry<Note> extends Judged {
  /** Its table's name: every later revision an entry stands in has a table of its own by it. */
  readonly table: string;
  readonly key: unknown;
  readonly context: unknown;
  madeStandIn?: { readonly value: unknown };
  value: unknown;
  running: boolean;
  /** The entries it read, for its notes and for Tarjan's. */
  readonly reads: Set<Entry<Note>>;
  /** Every read, in the order made, for a later revision to replay. */
  readonly log: Read<Note>[];
  /** While it computes, the inputs it has read, so it logs each once. */
  inputsRead: Set<InputRead> | undefined;
  /** While it computes, how far it was given the notes of what it read (`Entries.newNotesRead`). */
  notesGiven: NotesGiven<Note> | undefined;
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

/** How far an entry was given the notes of what it read, for the next ask to go on from. */
export interface NotesGiven<Note> {
  /** How many reads of its log were looked at. */
  read: number;
  /** The entries whose notes it was given. */
  readonly walked: Set<Entry<Note>>;
  /** Those it reached still open when last looked at, which may make notes yet. */
  open: readonly Entry<Note>[];
}

/** Whether `entry`, done computing, lies on a cycle. */
export function isMember<Note>(entry: Entry<Note>): boolean {
  return entry.lowest < entry.order || entry.reachedRunning;
}

/** Whether a later revision may take `entry` over: it is done, and on no cycle. */
export function isTakeable<Note>(entry: Entry<Note>): boolean {
  return !(entry.running || entry.member);
}

/**
 * What `entry`, of a table made with `options`, answers while it computes or once found in a cycle:
 * its stand-in.
 */
export function standInOf<Note>(
  entry: Entry<Note>,
  { name, cyclic }: TableOptions<unknown, unknown, unknown>,
): unknown {
  const standIn = cyclic?.standIn;
  if (standIn !== undefined) {
    entry.madeStandIn ??= { value: standIn(entry.key, entry.context) };
    return entry.madeStandIn.value;
  }
  return entry.running
    ? unreachable(
        `An entry of '${name}' was reached again while it computed, and the table has no stand-in.`,
      )
    : entry.value;
}
