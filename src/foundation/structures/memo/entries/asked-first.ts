/**
 * Producing what an entry is sure to ask for before the entry itself (index.ts), so a chain of
 * entries each asking for the next is not a chain of calls as deep as it is long.
 *
 * - **Deepest first, by a walk keeping its own stack:** what a table says an entry asks for of it
 *   (`askedFirst`), and what those do, each produced once everything it asks for is; so each finds
 *   that done, in the revision computing it and in one taking it over alike.
 * - **Read by nobody yet.** What is produced so, the entry that asked logs once it reads it itself;
 *   what the walk reads to find its way is no read of that entry's either. Rejected: the caller
 *   asking in that order itself, whose log then holds every entry under it, a chain's length for
 *   each of its entries, and which a later revision replaying an entry in the middle doesn't do.
 * - **Not a stand-in's making** (index.ts `#answerOf`), which also keeps reads out of the entry on
 *   top, but only the inputs: an entry a stand-in reads is one its reader depends on, where one
 *   produced here is none until the reader asks for it.
 * - **A cycle of them** is left to its own entries: one already having its own produced is skipped,
 *   and answers, once it runs, as any entry reached while it computes does.
 */

import { postorder } from '../../graphs/dominators.ts';
import type { Asked, Entry, Table } from './entry.ts';

/** What the walk asks of the revision it produces entries in. */
interface Producing<Note> {
  /** The entry computing now. */
  readonly running: Entry<Note> | undefined;
  /** Whether the revision holds the entry of a key of the table. */
  readonly holds: (key: unknown) => boolean;
  /** Produces the entry `asked` names, of the table. */
  readonly produce: (asked: Asked<unknown, unknown>) => void;
}

export class AskingFirst<Note> {
  /** The entry on top as each walk started, innermost last: what it reads meanwhile isn't its own. */
  readonly #askers: (Entry<Note> | undefined)[] = [];

  /** The entry logging what is read now, `running` the one computing: none while it asks first. */
  readerAmong(running: Entry<Note> | undefined): Entry<Note> | undefined {
    const asksFirst = this.#askers.length > 0 && this.#askers.at(-1) === running;
    return asksFirst ? undefined : running;
  }

  /** Produces what `asked`'s entry asks for first of `table`, and what those do (the banner). */
  produce(
    { options, askingFirst }: Table<Note>,
    asked: Asked<unknown, unknown>,
    { running, holds, produce }: Producing<Note>,
  ): void {
    const { askedFirst } = options;
    if (askedFirst === undefined || askingFirst.has(asked.key)) {
      return;
    }

    const unheld = ({ key, context }: Asked<unknown, unknown>) =>
      askedFirst(key, context).filter((each) => !(askingFirst.has(each.key) || holds(each.key)));
    askingFirst.add(asked.key);
    this.#askers.push(running);
    try {
      // The last is `asked` itself, which the revision produces once this is done.
      postorder({ root: asked, next: unheld }, ({ key }) => key)
        .slice(0, -1)
        .forEach(produce);
    } finally {
      this.#askers.pop();
      askingFirst.delete(asked.key);
    }
  }
}
