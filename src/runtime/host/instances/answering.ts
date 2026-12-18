/**
 * How the calls into an instance are answered (§17.1, §17.3), one home for each kind of
 * invocation, so a call made and a call read back from a snapshot are built alike:
 *
 * - **Its root call**, the one it was spawned to run: its return finishes the instance.
 * - **A caller's call**, answered as `invocationOf` is told; a host's call is one, its answer built
 *   from what the snapshot keeps of it (host-answers.ts).
 * - **A call answering no one**: its caller went with the runtime that ran it, or it is a call run
 *   again, whose caller was told of the panic it retries.
 */

import type { InstanceReference } from '../../../definition/tables/instance-reference.ts';
import type { RunTables } from '../../../definition/tables/run-tables.ts';
import { tooDeepToPersist } from '../../../definition/values/depth.ts';
import { JsonError, jsonTypeOf, plainOfJson } from '../../../definition/values/json-values.ts';
import { copied } from '../../../definition/values/replacing.ts';
import type { Value } from '../../../definition/values/values.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { Panic } from '../../natives/panic.ts';
import type { InstanceEnd, InvocationEnd } from '../../run/instances/instances.ts';
import type { HostCallInto, Invocation } from '../../run/instances/invocations.ts';
import type { Run } from '../../run/run.ts';

/**
 * Whether a caller hears the instance's panic: not once it let go of the call, and never the loop
 * serving jobs, which leaves it to the host (§17.3); a host's call, which a snapshot keeps
 * (host-answers.ts).
 */
export interface Hearing {
  readonly hears: () => boolean;
  readonly host?: HostCallInto;
}

/** The invocation of a call into an instance heard as `hearing` says, `answer` told how it ended. */
export function invocationOf(
  { hears, host }: Hearing,
  answer: (end: InvocationEnd) => void,
): Invocation {
  return { answer, root: false, hears, ...(host === undefined ? {} : { host }) };
}

/** A call into the instance that answers no one. */
export function unheardInvocation(): Invocation {
  return invocationOf({ hears: hearsNothing }, () => undefined);
}

/** The invocation of an instance's spawned call: its return finishes the instance (§17.1). */
export function rootInvocation(run: Run, encoder: InstanceReference | undefined): Invocation {
  return {
    answer: (end) => {
      if (end.kind === 'unanswered') {
        unreachable("An instance's root call waits on no end, its own being the instance's.");
      }
      run.instance.ended(
        end.kind === 'returned' ? finished(run, end.value, end.holder, encoder) : end,
      );
    },
    root: true,
    hears: hearsNothing,
  };
}

/**
 * How `run`'s instance ends, its root call having returned `outcome`, which `holder` holds: its
 * outcome encoded by `encoder` in the instance (§17.1), as a mock replacing it answers, then the run
 * finished, letting go of `holder` and of all else the instance holds (§16); panicked if encoding
 * or a disposal panics; the end keeping the outcome as returned (`keptOutcome`).
 */
function finished(
  run: Run,
  outcome: Value,
  holder: Value,
  encoder: InstanceReference | undefined,
): InstanceEnd {
  try {
    const encoded = encoder === undefined ? {} : { encoded: encodedOutcome(run, encoder, outcome) };
    const kept = keptOutcome(outcome);
    run.finish([holder]);
    return { kind: 'finished', outcome: kept, ...encoded };
  } catch (error) {
    return { kind: 'panicked', ...run.traces.panicOf(error) };
  }
}

/**
 * `outcome` as `encoder` writes it, as a host reads it (`outcomeJson`). One too deep to persist
 * panics as its commit would (§14), before its codec walks it into JSON twice as deep.
 */
function encodedOutcome(run: Run, encoder: InstanceReference, outcome: Value): unknown {
  const refused = tooDeepToPersist(outcome);
  if (refused !== undefined) {
    throw new Panic(refused);
  }
  return outcomeJson(run.tables, run.callInstance(encoder, [outcome]) as Value, panicking);
}

/**
 * What an instance's end keeps of the outcome its root returned, taken before its run finishes: a
 * copy no count sees. The end keeps it for good, but holding it would keep the outcome's own
 * disposables from being disposed as the run finishes, and that finishing may change in place what
 * it no longer counts as held (proposal 25B, rule 3).
 */
export function keptOutcome(outcome: Value): Value {
  return copied(outcome);
}

/** The `hears` of an invocation whose caller never hears the instance's panic. */
const hearsNothing = (): boolean => false;

/**
 * `encoded`, an outcome its codec wrote as `Json`, as a host reads it: plain JSON, nesting no deeper
 * than a persisted value may in JSON's own levels (§14), which a `Json` value takes two of its own
 * to hold. One JSON can't hold fails with what `unfit` makes of why: an instance's panics it
 * (`panicking`), checked first for a depth no commit could persist (`encodedOutcome`); a live
 * start's refuses the host's start (../entries/starts.ts), which nothing persists.
 */
export function outcomeJson(
  tables: Pick<RunTables, 'types'>,
  encoded: Value,
  unfit: (error: JsonError) => Error,
): unknown {
  try {
    return plainOfJson(encoded, jsonTypeOf(tables.types));
  } catch (error) {
    if (error instanceof JsonError) {
      throw unfit(error);
    }
    throw error;
  }
}

/** How JSON that can't hold an instance's outcome fails it: a panic of the instance. */
export function panicking(error: JsonError): Panic {
  return new Panic(`JSON can't hold the outcome: ${error.message}`, { cause: error });
}
