/**
 * Results computed once per key, each kept as an entry with what it read while it computed, so a
 * later revision takes an entry over when every read still answers alike, and an answer never
 * depends on who asked first (docs/work/done/m6-m7/incremental-checking.md §1).
 *
 * - A table names one kind of result and computes it from a key, with the context the key was asked
 *   in (which the key decides), so any revision can compute any entry: also one a later revision
 *   asks for again while it verifies another.
 * - An entry logs its reads in the order made, each with the answer it got: the entries it asked
 *   for, the inputs it read (named reads of what a revision is computed over, such as a program),
 *   and the notes of what it had read so far.
 * - A revision made with a previous one holds an entry of it as it is where nothing under it changed
 *   (unchanged.ts), and takes any other over by replaying its reads in order. The
 *   first answer its table or input doesn't count equal stops the replay, and the entry is computed
 *   instead. Everything before that read answered alike, so computing makes the same reads up to
 *   it: what replay did is neither wasted nor wrong. A read entry computed again and found equal
 *   ends the walk there (early cutoff), and the entries replay takes over join this revision. One
 *   about what this revision lacks, such as a module gone, has no answer, so it isn't equal.
 * - A key a revision never asked for is taken over from what that revision would take it over from
 *   itself: replay checks every read here, whichever revision made the entry, and a revision made
 *   but not yet asked (a checker made just before an edit is tried out) holds nothing of its own.
 * - A cycle's members are the entries of a strongly connected component of what read what (Tarjan's
 *   algorithm, run as entries compute). A member answers its table's stand-in, which is also what
 *   reaching a running entry answers, so every member sees every other as its stand-in whichever
 *   was entered first. A member is never taken over: what it answers depends on its whole cycle.
 *   So a table's stand-in answers in every cycle its entries join, not only where one reaches
 *   itself: giving a table one decides what it answers in each of them.
 *   Reaching an entry of a table with no stand-in while it computes is a broken invariant; a table
 *   that can answer such a reach itself asks whether the entry is running first.
 * - Reading whether entries run or were computed, from inside another entry, answers by who asked
 *   first, the one exception to answering alike; a table answering a reach of its own running entry
 *   as its stand-in (`running(key)`) is not one. Each reader steering an answer so avoids reaching
 *   entries that may lead back into a running one, and answers as the cycle would: a stand-in
 *   can't take its place, since it finalizes and reports every member of a cycle where recursion is
 *   legitimate (type `match`es, defaults typing their parameters), and keeping such answers out of
 *   the cache made later recomputes read the entries they fed, a cycle of their own. The readers,
 *   each pointing here: `anyRunning`, by the checker's type `match`es (`resolving`) and endless
 *   defaulted fields (`isEndless`: defaults typing, a cut walking); `running(key)` steering, by a
 *   layout typing a field by its default (`typingDefaultOf`) and the defaults cycle's report
 *   (`#typedOnCycle`); `computed(key)` as "checked already", by the cut's edges (`#checkedEdges`).
 *   The checker's revisions and editor sweeps guard what these answers leave cached.
 * - A chain of entries each asking for the next is not computed one inside another: what a table
 *   says an entry is sure to ask for is produced before it (asked-first.ts).
 * - A note belongs to the entry computing when it is made, and is read back by walking what an
 *   entry read; a note made outside every entry is a broken invariant.
 */

import type { Equality } from '../../equality.ts';
import { sameItems } from '../../equality.ts';
import { unreachable } from '../../unreachable.ts';
import { SequenceMemo, strongly } from '../index.ts';
import { AskingFirst } from './asked-first.ts';
import {
  type Entry,
  isMember,
  isTakeable,
  type Read,
  standInOf,
  type Table,
  type TableOptions,
} from './entry.ts';
import {
  GoneRead,
  type Input,
  type InputOptions,
  type InputReads,
  logInput,
  readOnce,
} from './input.ts';
import {
  askedFor,
  newNotesOfReads,
  notesFrom,
  notesOfReads,
  unwalkedNotes,
  type WalkedEntries,
} from './notes.ts';
import { named, register } from './registry.ts';
import { startedEntry } from './started-entry.ts';
import { UnchangedEntries } from './unchanged.ts';

/** One kind of result, by key, computed once in its revision. */
export interface EntryTable<Note, Key, Value, Context = void> {
  /** `key`'s answer: taken over or computed the first time it is asked for, read afterwards. */
  readonly get: (key: Key, context: Context) => Value;
  /** `key`'s answer, read as `get` reads it, if this revision ever had it; else undefined. */
  readonly computed: (key: Key) => Value | undefined;
  /**
   * Whether `key`'s entry is running, from its start through being taken over or computed: asking
   * for it now reaches it running, which answers its table's stand-in.
   */
  readonly running: (key: Key) => boolean;
  /**
   * Whether any of this table's entries is running: among those computing now, outermost first.
   * Read inside an entry, its answer depends on who asked first (the banner).
   */
  readonly anyRunning: () => boolean;
  /** Whether `key`'s entry, done computing, lies on a cycle: answers its stand-in, reported. */
  readonly onCycle: (key: Key) => boolean;
  /** The notes of `key`'s entry and of every entry it read, transitively. */
  readonly notesFrom: (key: Key) => readonly Note[];
  /**
   * The notes `notesFrom` gives, but for those of the entries `walked` holds, adding each it
   * reaches: how a caller reading many entries reads each note once.
   */
  readonly unwalkedNotes: (key: Key, walked: WalkedEntries) => readonly Note[];
}

/** What a revision is made from. */
interface RevisionOptions<Note> {
  /** The revision whose entries this one may take over. */
  readonly previous?: Entries<Note> | undefined;
  /** Called each time an entry is computed rather than taken over: a seam for tests to count. */
  readonly observe?: ((table: string, key: unknown) => void) | undefined;
}

const sameNotes = sameItems<unknown>();

/** Every table and input of one revision, and the entries computing now. */
export class Entries<Note> {
  /** The revision this one takes entries over from, and which of them stand here as they are. */
  #previous:
    | { readonly revision: Entries<Note>; readonly unchanged: UnchangedEntries<Note> }
    | undefined;
  readonly #observe: ((table: string, key: unknown) => void) | undefined;
  readonly #tables = new Map<string, Table<Note>>();
  readonly #inputs = new Map<string, Input>();
  /** Each input read, by its name and arguments: read again, it answers alike. */
  readonly #inputReads: InputReads = new SequenceMemo(strongly);
  /** The entries computing now, innermost last. */
  readonly #running: Entry<Note>[] = [];
  /** Tarjan's stack: the running entries and the computed ones whose component is still open. */
  readonly #open: Entry<Note>[] = [];
  #started = 0;
  /** How many earlier entries are being asked of again, one inside another. */
  #replaying = 0;
  /**
   * The entry on top as each stand-in being made now started, innermost last: the inputs a stand-in
   * reads itself it logs in none (`#answerOf`); an entry it computes logs its own as any does.
   */
  readonly #makingStandIns: (Entry<Note> | undefined)[] = [];
  readonly #askingFirst = new AskingFirst<Note>();

  constructor({ previous, observe }: RevisionOptions<Note> = {}) {
    this.#previous = previous && {
      revision: previous,
      unchanged: new UnchangedEntries(this.#tables, (read) => {
        const input = named(this.#inputs, read.input);
        // Read apart from `#inputReads`: keeping a program's tens of thousands of reads there cost
        // an edit a fifth more than reading again the few its entries then ask for.
        return input.isThere(...read.args) && input.equal(read.answer, input.read(...read.args));
      }),
    };
    this.#observe = observe;
  }

  /** A table of this revision. */
  table<Key, Value, Context = void>(
    options: TableOptions<Key, Value, Context>,
  ): EntryTable<Note, Key, Value, Context> {
    const table: Table<Note> = {
      options: options as TableOptions<unknown, unknown, unknown>,
      entries: new Map(),
      askingFirst: new Set(),
    };
    register(this.#tables, options.name, table);
    return {
      get: (key, context) => this.#get(table, key, context) as Value,
      computed: (key) => {
        const entry = table.entries.get(key);
        return entry === undefined ? undefined : (this.#read(entry) as Value);
      },
      running: (key) => table.entries.get(key)?.running === true,
      onCycle: (key) => table.entries.get(key)?.member === true,
      anyRunning: () => this.#running.some((entry) => entry.table === options.name),
      notesFrom: (key) => notesFrom(askedFor(table, key)),
      unwalkedNotes: (key, walked) => unwalkedNotes(askedFor(table, key), walked),
    };
  }

  /** An input of this revision: `options.read`, each answer recorded in the entry computing now. */
  input<Args extends readonly unknown[], Value>(
    options: InputOptions<Args, Value>,
  ): (...args: Args) => Value {
    const input: Input = {
      read: options.read as Input['read'],
      equal: (options.equal ?? Object.is) as Equality<unknown>,
      isThere: (options.isThere ?? (() => true)) as Input['isThere'],
    };
    register(this.#inputs, options.name, input);
    return (...args) => this.#readInput(options.name, input, args) as Value;
  }

  /** Lets go of the previous revision: entries this one hasn't taken over are computed anew. */
  release(): void {
    this.#previous = undefined;
  }

  /** Adds `note` to the entry computing now. */
  note(note: Note): void {
    this.#current().notes.push(note);
  }

  /**
   * What `work` gives, the notes the entry computing now makes meanwhile kept only where `keeps`
   * says so once it is done: a try whose findings stand only if it is the one kept. What it read
   * stays read, as what any try read decides which one is kept.
   */
  tentatively<Result>(work: () => Result, keeps: () => boolean): Result {
    const { notes } = this.#current();
    const before = notes.length;
    const result = work();
    if (!keeps()) {
      notes.length = before;
    }
    return result;
  }

  /** The notes the entry computing now has made itself, so far. */
  notesMade(): readonly Note[] {
    return this.#current().notes;
  }

  /**
   * The notes of the entry computing now and of every entry it has read so far. What it read
   * noted is a read of its own, which a later revision replays.
   */
  notesReached(): readonly Note[] {
    return [...this.#current().notes, ...this.#readNotes()];
  }

  /** The notes of every entry the entry computing now has read so far, logged as its read. */
  #readNotes(): readonly Note[] {
    const running = this.#current();
    const notes = notesOfReads(running);
    running.log.push({ kind: 'notes', notes });
    return notes;
  }

  /**
   * The notes of every entry the entry computing now has read, but for those an earlier call in it
   * gave: how an entry asking after each of many reads is given each note once. One of a cycle not
   * closed yet may be given again.
   */
  newNotesRead(): readonly Note[] {
    const running = this.#current();
    running.notesGiven ??= { read: 0, walked: new Set(), open: [] };
    const notes = newNotesOfReads(running, running.notesGiven);
    running.log.push({ kind: 'newNotes', notes });
    return notes;
  }

  #current(): Entry<Note> {
    return this.#running.at(-1) ?? unreachable('A note was made or read outside every entry.');
  }

  #get(table: Table<Note>, key: unknown, context: unknown): unknown {
    const found =
      this.#held(table, key) ??
      (table.options.askedFirst && this.#heldOnceAskedFirst(table, key, context));
    if (found !== undefined) {
      return this.#read(found);
    }
    const started = this.#start(table, key, context);
    table.entries.set(key, started);
    try {
      return this.#produce(started, table.options);
    } catch (error) {
      table.entries.delete(key);
      throw error;
    }
  }

  /** The entry of `key` this revision holds: its own, or an earlier one's standing as it is. */
  #held(table: Table<Note>, key: unknown): Entry<Note> | undefined {
    return table.entries.get(key) ?? this.#standing(table, key);
  }

  /** The entry of `key`, where producing what it asks for first (asked-first.ts) made it too. */
  #heldOnceAskedFirst(table: Table<Note>, key: unknown, context: unknown): Entry<Note> | undefined {
    this.#askingFirst.produce(
      table,
      { key, context },
      {
        running: this.#running.at(-1),
        holds: (each) => this.#held(table, each) !== undefined,
        produce: (each) => this.#get(table, each.key, each.context),
      },
    );
    return table.entries.get(key);
  }

  /** The entry computing now, where it logs what it reads. */
  #reader(): Entry<Note> | undefined {
    return this.#askingFirst.readerAmong(this.#running.at(-1));
  }

  #readInput(name: string, input: Input, args: readonly unknown[]): unknown {
    const read = readOnce(this.#inputReads, { name, input, args }, this.#replaying > 0);
    const reader = this.#reader();
    const makesStandIn = this.#makingStandIns.length > 0 && this.#makingStandIns.at(-1) === reader;
    if (reader !== undefined && !makesStandIn) {
      logInput(reader, read);
    }
    return read.answer;
  }

  /**
   * What `entry` answers: its value, or its stand-in, made here where first needed. The inputs a
   * stand-in reads itself are logged by no entry: the one on top may be one taken over, which logs
   * none, and its reader's log holds the member it read, which a later revision, taking no member
   * over, makes a stand-in of again from the inputs then. An entry the stand-in computes is on top
   * while it computes, so it logs its own.
   */
  #answerOf(entry: Entry<Note>): unknown {
    if (isTakeable(entry)) {
      return entry.value;
    }
    this.#makingStandIns.push(this.#running.at(-1));
    try {
      return standInOf(entry, named(this.#tables, entry.table).options);
    } finally {
      this.#makingStandIns.pop();
    }
  }

  /** Records that the entry computing now, if any, read `target`, and answers what it reads. */
  #read(target: Entry<Note>): unknown {
    const reader = this.#reader();
    const first = reader !== undefined && !reader.reads.has(target);
    if (reader !== undefined) {
      reader.reads.add(target);
      if (target.open) {
        reader.lowest = Math.min(reader.lowest, target.order);
      }
    }
    if (target.running) {
      target.reachedRunning = true;
    }
    const answer = this.#answerOf(target);
    if (first) {
      reader.log.push({ kind: 'entry', entry: target, answer });
    }
    return answer;
  }

  /** A new entry of `key`, read by the entry computing now, if any. */
  #start(table: Table<Note>, key: unknown, context: unknown): Entry<Note> {
    const entry = startedEntry<Note>(table.options.name, { key, context, order: this.#started });
    this.#started += 1;
    this.#reader()?.reads.add(entry);
    return entry;
  }

  /**
   * Takes `entry` over from the previous revision, or computes it, and answers it to the entry that
   * asked; a member of a cycle is reported by its table, inside itself.
   */
  #produce(entry: Entry<Note>, options: Table<Note>['options']): unknown {
    const reader = this.#reader();
    const depth = this.#open.length;
    this.#running.push(entry);
    this.#open.push(entry);
    try {
      if (!this.#takeOver(entry)) {
        entry.inputsRead = new Set();
        this.#observe?.(options.name, entry.key);
        entry.value = options.compute(entry.key, entry.context);
        entry.member = isMember(entry);
        if (entry.member) {
          options.cyclic?.reportMember?.(entry.key, entry.context);
        }
      }
    } catch (error) {
      this.#close(depth);
      throw error;
    } finally {
      this.#running.pop();
      entry.running = false;
      entry.inputsRead = undefined;
      entry.notesGiven = undefined;
    }
    if (reader !== undefined) {
      reader.lowest = Math.min(reader.lowest, entry.lowest);
    }
    if (entry.lowest === entry.order) {
      this.#close(depth);
    }
    const answer = this.#answerOf(entry);
    reader?.log.push({ kind: 'entry', entry, answer });
    return answer;
  }

  /**
   * Whether `entry`, running, took over its previous revision's: every read replayed alike, and
   * nothing it replayed reached back to it. Otherwise it is left to compute, its replay dropped.
   */
  #takeOver(entry: Entry<Note>): boolean {
    const before = this.#before(entry.table, entry.key);
    if (before === undefined) {
      return false;
    }
    if (before.log.every((read) => this.#replays(read)) && !isMember(entry)) {
      entry.value = before.value;
      entry.notes.push(...before.notes);
      return true;
    }
    entry.reads.clear();
    entry.log.length = 0;
    entry.notesGiven = undefined;
    return false;
  }

  /** Whether `entry`, an earlier revision's, answers `answer` here too; not where what it is of is gone. */
  #replaysEntry({ table: name, key, context }: Entry<Note>, answer: unknown): boolean {
    const table = named(this.#tables, name);
    const { equal = Object.is } = table.options;
    this.#replaying += 1;
    try {
      return equal(answer, this.#get(table, key, context));
    } catch (error) {
      if (error instanceof GoneRead) {
        return false;
      }
      throw error;
    } finally {
      this.#replaying -= 1;
    }
  }

  /** Whether `read` answers in this revision what it answered when it was made. */
  #replays(read: Read<Note>): boolean {
    switch (read.kind) {
      case 'entry': {
        return this.#replaysEntry(read.entry, read.answer);
      }
      case 'input': {
        // The log replayed holds each read once already, so it is logged again as it is.
        this.#current().log.push(read);
        return this.#previous?.unchanged.answersAlike(read) === true;
      }
      case 'notes':
        return sameNotes(read.notes, this.#readNotes());
      case 'newNotes':
        return sameNotes(read.notes, this.newNotesRead());
      default: {
        const unhandled: never = read;
        return unhandled;
      }
    }
  }

  /** The entry of `key` in the table named `name` this revision may take over. */
  #before(name: string, key: unknown): Entry<Note> | undefined {
    const previous = this.#previous;
    return previous === undefined ? undefined : previous.revision.#takeable(name, key);
  }

  /** The previous revision's entry of `key`, if it stands in this one as it is, held here now. */
  #standing({ options }: Table<Note>, key: unknown): Entry<Note> | undefined {
    const before = this.#before(options.name, key);
    return before !== undefined && this.#previous?.unchanged.stands(before) ? before : undefined;
  }

  /**
   * The entry of `key` in the table named `name` a later revision may take over: this revision's,
   * or, for a key it never asked for, the one it would itself take over.
   */
  #takeable(name: string, key: unknown): Entry<Note> | undefined {
    const entry = this.#tables.get(name)?.entries.get(key);
    if (entry === undefined) {
      return this.#before(name, key);
    }
    return isTakeable(entry) ? entry : undefined;
  }

  /** Closes the component made of the open entries from `depth` up. */
  #close(depth: number): void {
    for (const each of this.#open.splice(depth)) {
      each.open = false;
    }
  }
}
