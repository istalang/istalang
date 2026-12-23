/**
 * The entries of earlier revisions that stand as they are in a later one (index.ts): those under
 * which every input answers alike. The later revision holds such an entry itself, with everything
 * under it, and replays only what reaches a change: replaying every read of a program of hundreds
 * of modules cost a second an edit, nearly all of it on what no edit touched.
 *
 * - Each distinct input read and each entry is judged once a revision, however many read it.
 * - Reads are judged in the order made, up to the first that changed, as replay does: what an entry
 *   read after it may no longer be there to read (a node of a tree since edited).
 * - A cycle's member never stands, nor does what read one: a stand-in's own input reads are in no
 *   log.
 */

import { type Entry, type Input, type InputRead, isTakeable, named, type Table } from './entry.ts';

/** A revision's tables and inputs, by name. */
export interface Registries<Note> {
  readonly tables: ReadonlyMap<string, Table<Note>>;
  readonly inputs: ReadonlyMap<string, Input>;
}

export class UnchangedEntries<Note> {
  readonly #revision: Registries<Note>;
  readonly #judged = new Map<Entry<Note> | InputRead, boolean>();

  /** The entries standing in `revision`. */
  constructor(revision: Registries<Note>) {
    this.#revision = revision;
  }

  /** Whether `read`'s input answers in this revision what it answered when it was read. */
  answersAlike(read: InputRead): boolean {
    const judged = this.#judged.get(read);
    if (judged !== undefined) {
      return judged;
    }
    const input = named(this.#revision.inputs, read.input);
    const alike = input.equal(read.answer, input.read(...read.args));
    this.#judged.set(read, alike);
    return alike;
  }

  /**
   * Whether `entry`, an earlier revision's, stands in this one, whose table then holds it. Whatever
   * under it stands is held too, though it doesn't itself: replaying it takes those over first.
   */
  stands(entry: Entry<Note>): boolean {
    const judged = this.#judged.get(entry);
    if (judged !== undefined) {
      return judged;
    }
    // Notes are those of the entries read, which stand where the reads before them do.
    const stands =
      isTakeable(entry) &&
      entry.log.every(
        (read) =>
          read.kind === 'notes' ||
          (read.kind === 'input' ? this.answersAlike(read) : this.stands(read.entry)),
      ) &&
      this.#holds(entry);
    this.#judged.set(entry, stands);
    return stands;
  }

  /**
   * Whether this revision's table holds `entry`, put there unless it holds another entry of its key:
   * one made from a revision never asked can hold an entry of an older revision than its reader's,
   * whose notes would then be read twice.
   */
  #holds(entry: Entry<Note>): boolean {
    const { entries } = named(this.#revision.tables, entry.table);
    const held = entries.get(entry.key);
    if (held === undefined) {
      entries.set(entry.key, entry);
    }
    return held === undefined || held === entry;
  }
}
