/**
 * A body checked in two passes, each an entry of its own (§6.1,
 * docs/work/done/inferred-contexts/design.md, "Two passes over a body"): a function's, a constant's
 * initializer, a function's defaults, an annotation's value.
 *
 * - **Provisional:** it reads contexts as declared, recording what inferred ones leave open
 *   (contexts/body/context-records.ts), which solving reads
 *   (constructs/declarations/functions/contexts/contexts.ts). What a check decides of types alone,
 *   an inferred result or a constant's type, is read off it, so no type waits on a solution, which
 *   may read the bodies that type is read in.
 * - **Final:** it reads every context solved, and is the body everything else reads, its reports
 *   the body's: the provisional pass's are set aside. It is the provisional body itself, its
 *   reports made again, where no inferred context mattered to it (`readsNoInferred`), a check of
 *   what that pass recorded, so a body outside code using contexts is checked once.
 */

import { callerParameter } from '../../../../foundation/language/well-known/index.ts';
import type { Entries, EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { FrameRecords } from '../../contexts/body/context-records.ts';
import {
  type ContextReading,
  type ContextRecords,
  noRecords,
} from '../../contexts/body/pass-records.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import { contextFieldsOf } from '../../types/fitting/fit/conversions/contexts.ts';

/** A body as one pass checked it, and what a provisional pass recorded of contexts. */
export interface ReadBody {
  readonly body: CheckedBody;
  readonly records: ContextRecords | undefined;
}

/**
 * A provisional pass (the banner): its body, none where the pass lies on a cycle of reads; its
 * records; and what it reported, set aside.
 */
export interface Provisional {
  readonly body: CheckedBody | undefined;
  readonly records: ContextRecords;
  readonly reports: readonly CheckerNote[];
}

/** A provisional pass on a cycle of reads, such as a function used as a value by one it calls. */
const unread: Provisional = {
  body: undefined,
  records: noRecords,
  reports: [],
};

/** What bodies of one kind are: their name, and how a pass checks one, reading as `reading` says. */
export interface PassedBodies<Key, Context> {
  readonly name: string;
  readonly check: (key: Key, context: Context, reading: ContextReading) => ReadBody;
  readonly reportMember?: ((key: Key, context: Context) => void) | undefined;
}

/** The bodies of one kind, each checked in two passes (the banner). */
export class BodyPasses<Key, Context = void> {
  readonly #checker: CheckerContext;
  readonly #provisional: EntryTable<CheckerNote, Key, Provisional, Context>;
  readonly #final: EntryTable<CheckerNote, Key, CheckedBody, Context>;

  /**
   * The bodies named `name`, each checked by `check`; a cycle through a provisional pass reported by
   * `reportMember`, where given, else where its other members are, as its reports are set aside.
   */
  constructor(
    checker: CheckerContext,
    { name, check, reportMember = () => undefined }: PassedBodies<Key, Context>,
  ) {
    const { entries } = checker;
    this.#checker = checker;
    this.#provisional = entries.table({
      name: `provisional ${name}`,
      compute: (key, context) => provisionalPass(entries, () => check(key, context, 'declared')),
      cyclic: { standIn: () => unread, reportMember },
    });
    this.#final = entries.table({
      name,
      compute: (key, context) => {
        const provisional = this.#provisional.get(key, context);
        if (
          provisional.body === undefined ||
          !readsNoInferred(this.#checker, provisional.records)
        ) {
          return check(key, context, 'solved').body;
        }
        for (const report of provisional.reports) {
          entries.note(report);
        }
        return provisional.body;
      },
    });
  }

  /** `key`'s provisional pass (the banner). */
  provisional(key: Key, context: Context): Provisional {
    return this.#provisional.get(key, context);
  }

  /**
   * `key`'s body as a type is read off it: its provisional pass's, unless that pass typed a function
   * value's context other than solved (`typesValuesAsSolved`), the final pass's then; none where
   * the provisional pass lies on a cycle of reads.
   */
  typed(key: Key, context: Context): CheckedBody | undefined {
    const { body, records } = this.#provisional.get(key, context);
    return body === undefined || typesValuesAsSolved(this.#checker, records)
      ? body
      : this.#final.get(key, context);
  }

  /** `key`'s body as its final pass checks it (the banner). */
  final(key: Key, context: Context): CheckedBody {
    return this.#final.get(key, context);
  }
}

/** The provisional pass `check` makes, its reports set aside (the banner). */
function provisionalPass(entries: Entries<CheckerNote>, check: () => ReadBody): Provisional {
  let reports: readonly CheckerNote[] = [];
  const { body, records } = entries.tentatively(
    () => {
      const read = check();
      reports = [...entries.notesMade()];
      return read;
    },
    () => false,
  );
  return { body, records: records ?? noRecords, reports };
}

/**
 * Whether no inferred context mattered to a provisional pass that recorded `records`, so the final
 * pass would check its body alike: no frame in it, its own function's or a local function's,
 * needed anything (`framesNothing`); and it typed each function it named as a
 * value as solved (`typesValuesAsSolved`).
 */
function readsNoInferred(
  checker: Pick<CheckerContext, 'declaredContextOf' | 'contextParameterOf'>,
  records: ContextRecords,
): boolean {
  return (
    [records, ...records.locals.values()].every((frame) => framesNothing(checker, frame)) &&
    typesValuesAsSolved(checker, records)
  );
}

/**
 * Whether a frame that recorded `frame` came to take nothing a call doesn't give itself: it
 * needed nothing of its own; and each function it called whose context was inferred took none but
 * `__caller`, which the call gives itself, with no struct spread as its context.
 */
function framesNothing(
  checker: Pick<CheckerContext, 'contextParameterOf'>,
  { needs, edges }: FrameRecords,
): boolean {
  return (
    needs.length === 0 &&
    edges.every(({ callee, spreads }) => {
      const fields = contextFieldsOf(checker.contextParameterOf(callee)?.type);
      return !spreads && fields?.every(({ name }) => name === callerParameter) === true;
    })
  );
}

/**
 * Whether a provisional pass that recorded `records` typed each function it named as a value as
 * the final pass does: its written context, `__caller` not added beside it, or an inferred one
 * none (resolution/choosing/function-values.ts).
 */
function typesValuesAsSolved(
  checker: Pick<CheckerContext, 'declaredContextOf' | 'contextParameterOf'>,
  { values }: ContextRecords,
): boolean {
  return values.every((value) => {
    const solved = checker.contextParameterOf(value)?.type;
    return checker.declaredContextOf(value)?.kind === 'written'
      ? !contextFieldsOf(solved)?.some(({ name }) => name === callerParameter)
      : solved === undefined;
  });
}
