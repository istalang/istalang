/**
 * The entries of earlier revisions that stand as they are in a later one (index.ts): those under
 * which every input answers alike. The later revision holds such an entry itself, with everything
 * under it, and replays only what reaches a change: replaying every read of a program of hundreds
 * of modules cost a second an edit, nearly all of it on what no edit touched.
 *
 * - An input's answer is compared once with each answer an earlier revision logged, and an entry is
 *   judged once, however many read them. Where revisions made from one are asked by turns, each
 *   stamps over what the other judged, so an entry a revision holds stands without its stamp, and
 *   only what didn't stand is judged again.
 * - Reads are judged in the order made, up to the first that changed, as replay does: what an entry
 *   read after it may no longer be there to read (a node of a tree since edited).
 * - A cycle's member never stands, nor does what read one: a stand-in's own input reads are in no
 *   log.
 */

import { type Entry, type InputRead, isTakeable, type Table } from './entry.ts';
import { named } from './registry.ts';

/** How many revisions were made from another, each one's number stamped on what it judges. */
let revisions = 0;

export class UnchangedEntries<Note> {
  readonly #tables: ReadonlyMap<string, Table<Note>>;
  readonly #compare: (read: InputRead) => boolean;
  /** What this revision stamps what it judges with (`Judged`, entry.ts). */
  readonly #number: number;

  /**
   * The entries standing in the revision of `tables`, where `compare` says whether an input answers
   * what it did when it was read.
   */
  constructor(tables: ReadonlyMap<string, Table<Note>>, compare: (read: InputRead) => boolean) {
    revisions += 1;
    this.#number = revisions;
    this.#tables = tables;
    this.#compare = compare;
  }

  /** Whether `read`'s input answers in this revision what it answered when it was read. */
  answersAlike(read: InputRead): boolean {
    if (read.judgedBy !== this.#number) {
      read.isAlike = this.#compare(read);
      read.judgedBy = this.#number;
    }
    return read.isAlike;
  }

  /**
   * Whether `entry`, an earlier revision's, stands in this one, whose table then holds it. Whatever
   * under it stands is held too, though it doesn't itself: replaying it takes those over first.
   */
  stands(entry: Entry<Note>): boolean {
    // Each entry is judged after those it read, on a stack of the walk's own: entries each reading
    // the next make a chain as long as a program writes it.
    const path: { readonly entry: Entry<Note>; read: number }[] = [];
    const judge = (judged: Entry<Note>, isAlike: boolean) => {
      judged.isAlike = isAlike;
      judged.judgedBy = this.#number;
    };
    /** Judges `met` where its reads needn't be looked at, or leaves it on the path to be. */
    const meet = (met: Entry<Note>) => {
      if (met.judgedBy === this.#number) {
        return;
      }
      if (this.#entriesOf(met).get(met.key) === met) {
        judge(met, true);
      } else if (isTakeable(met)) {
        path.push({ entry: met, read: 0 });
      } else {
        judge(met, false);
      }
    };
    meet(entry);
    for (let top = path.at(-1); top !== undefined; top = path.at(-1)) {
      const read = top.entry.log[top.read];
      if (read?.kind === 'entry') {
        meet(read.entry);
      }
      if (path.at(-1) === top) {
        // Notes are those of the entries read, which stand where the reads before them do.
        const alike =
          read === undefined ||
          read.kind === 'notes' ||
          read.kind === 'newNotes' ||
          (read.kind === 'entry' ? read.entry.isAlike : this.answersAlike(read));
        if (read !== undefined && alike) {
          top.read += 1;
        } else {
          path.pop();
          judge(top.entry, alike && this.#holds(top.entry));
        }
      }
    }
    return entry.isAlike;
  }

  /**
   * Whether this revision's table holds `entry`, put there unless it holds another entry of its key:
   * one made from a revision never asked can hold an entry of an older revision than its reader's,
   * whose notes would then be read twice.
   */
  #holds(entry: Entry<Note>): boolean {
    const entries = this.#entriesOf(entry);
    const held = entries.get(entry.key);
    if (held === undefined) {
      entries.set(entry.key, entry);
    }
    return held === undefined || held === entry;
  }

  /** The entries this revision holds in the table of `entry`. */
  #entriesOf(entry: Entry<Note>): Map<unknown, Entry<Note>> {
    return named(this.#tables, entry.table).entries;
  }
}
