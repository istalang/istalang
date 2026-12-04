/**
 * What matching notes of a system's variables beside their bounds (system/index.ts): those whose
 * bounds disagreed, those the error type or `Never` met, the member variables given a value of
 * several members of their union, and the uses a body local's variable refused (proposal 21, Rule
 * 3). A system joining others takes on their notes with their bounds.
 *
 * A note is undone with the bounds (bounds/index.ts `rollback`): each is logged on the store's undo
 * log, so a probe that fails leaves no note behind, as it leaves no bound (B124). Why a whole match
 * fails (a variable whose bounds disagreed, a member variable given a value of several members) is
 * noted once it has failed (`made`), so a way it didn't end up taking gives no reason.
 */

import { type Answer, type BudgetReading, isPending, mayHold } from '../../../type/answers.ts';
import type { OpenKey, Type } from '../../../type/index.ts';
import { errorType, neverType } from '../../../type/primitives.ts';
import type { BoundUse } from '../../variable-bounds.ts';

/** Records how to undo a change, on the log the bounds are undone by. */
export type UndoLog = (undo: () => void) => void;

/** Why the match being made fails, as met last inside it. */
interface FailingMatch {
  readonly conflict?: OpenKey;
  readonly several?: readonly [OpenKey, Type];
}

export class MatchNotes {
  readonly #log: UndoLog;
  #failing: FailingMatch = {};
  readonly #conflicts = new Set<OpenKey>();
  readonly #metNever = new Set<OpenKey>();
  readonly #metError = new Set<OpenKey>();
  readonly #severalMembers = new Map<OpenKey, Type>();
  readonly #refusedUses = new Map<OpenKey, readonly BoundUse[]>();
  #waits = 0;

  constructor(log: UndoLog) {
    this.#log = log;
  }

  /** The variables whose bounds disagreed. */
  get conflicts(): ReadonlySet<OpenKey> {
    return this.#conflicts;
  }

  /** The member variables given a value of several members of their union, by what was given. */
  get severalMembers(): ReadonlyMap<OpenKey, Type> {
    return this.#severalMembers;
  }

  /** The uses each body local's variable refused, noted rather than failing (binding.ts). */
  get refusedUses(): ReadonlyMap<OpenKey, readonly BoundUse[]> {
    return this.#refusedUses;
  }

  /**
   * How many relations matching took as not yet decided (Rule 2), each fitted again once the
   * variables settle: a count, so a caller tells a match that waited by the count before and after.
   */
  get waits(): number {
    return this.#waits;
  }

  /**
   * Whether a relation answered `answer` holds for now, as matching takes it (`mayHold`, read as
   * `reading` says past its budget): one not yet decided holds, noted (`waits`).
   */
  held(answer: Answer, reading: BudgetReading): boolean {
    if (isPending(answer)) {
      this.#waits += 1;
      this.#log(() => {
        this.#waits -= 1;
      });
    }
    return mayHold(answer, reading);
  }

  /** Notes that `variable`, a body local's, refused `use`, which disagreed with its bounds. */
  refused(variable: OpenKey, use: BoundUse): void {
    const before = this.#refusedUses.get(variable);
    this.#refusedUses.set(variable, [...(before ?? []), use]);
    this.#log(() => {
      if (before === undefined) {
        this.#refusedUses.delete(variable);
      } else {
        this.#refusedUses.set(variable, before);
      }
    });
  }

  /** Runs a whole match, noting why it failed where it does (the banner); whether it matched. */
  made(match: () => boolean): boolean {
    this.#failing = {};
    const matched = match();
    const { conflict, several } = this.#failing;
    if (!matched && conflict !== undefined) {
      this.conflict(conflict);
    }
    if (!matched && several !== undefined) {
      this.severalMembersGiven(...several);
    }
    return matched;
  }

  /** Notes `variable` as the last whose bounds disagreed inside the match being made. */
  disagreed(variable: OpenKey): void {
    this.#failing = { ...this.#failing, conflict: variable };
  }

  /** Notes `variable`, a member variable, as the last given `given`, of several members. */
  severalGiven(variable: OpenKey, given: Type): void {
    this.#failing = { ...this.#failing, several: [variable, given] };
  }

  /** Notes that `variable`'s bounds disagreed. */
  conflict(variable: OpenKey): void {
    this.#added(this.#conflicts, variable);
  }

  /** Notes that `Never` was given where `variable` stands. */
  metNever(variable: OpenKey): void {
    this.#added(this.#metNever, variable);
  }

  /** Notes that the error type was given where `variable` stands. */
  metError(variable: OpenKey): void {
    this.#added(this.#metError, variable);
  }

  /** Notes that `variable`, a member variable, was given `given`, of several members. */
  severalMembersGiven(variable: OpenKey, given: Type): void {
    const before = this.#severalMembers.get(variable);
    this.#severalMembers.set(variable, given);
    this.#log(() => {
      if (before === undefined) {
        this.#severalMembers.delete(variable);
      } else {
        this.#severalMembers.set(variable, before);
      }
    });
  }

  /** What `variable` falls back to where no bound settles it: the error type or `Never` it met. */
  fallbackOf(variable: OpenKey): Type | undefined {
    if (this.#metError.has(variable)) {
      return errorType;
    }
    return this.#metNever.has(variable) ? neverType : undefined;
  }

  /** Takes on `other`'s notes. */
  adopt(other: MatchNotes): void {
    for (const variable of other.conflicts) {
      this.conflict(variable);
    }
    for (const variable of other.#metNever) {
      this.metNever(variable);
    }
    for (const variable of other.#metError) {
      this.metError(variable);
    }
    for (const [variable, given] of other.severalMembers) {
      this.severalMembersGiven(variable, given);
    }
    for (const [variable, uses] of other.refusedUses) {
      for (const use of uses.filter((each) => !this.#refusedUses.get(variable)?.includes(each))) {
        this.refused(variable, use);
      }
    }
  }

  /** Adds `variable` to `notes`, logging how to undo it where it is new. */
  #added(notes: Set<OpenKey>, variable: OpenKey): void {
    if (!notes.has(variable)) {
      notes.add(variable);
      this.#log(() => notes.delete(variable));
    }
  }
}
