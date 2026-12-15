/**
 * The answers of a host's calls into an instance (§17.3): a call into a case that waits for days
 * ends in some later activation, so its answer is reported by whichever world holds the instance as
 * the call ends, never by a callback of the runtime that made it.
 *
 * - What a snapshot keeps of the call (`HostCallInto`) is the host's id of it and the codec writing
 *   its outcome, so an instance read back answers it alike (instances/residents.ts).
 * - Its outcome is encoded the moment it returns, in the instance, as a spawned instance's outcome
 *   is (§17.4), and the answer leaves the instance at its commit, a discarded segment's never (§14).
 *   An encoding that panics answers with the panic, and JSON that can't hold the outcome, nesting
 *   too deep, with a panic saying so. How the instance ended answers a call still running as it
 *   ends: its panic, or unanswered.
 * - **Read back**, a host's call is answered alike, whichever world holds the instance; in a
 *   panicked instance, by no one, its panic having answered it.
 */

import { JsonError, jsonTypeOf, plainOfJson } from '../../../definition/values/json-values.ts';
import { copied } from '../../../definition/values/replacing.ts';
import type { Value } from '../../../definition/values/values.ts';
import type { Answer } from '../../instance-state.ts';
import type { InvocationEnd } from '../../run/instances/instances.ts';
import type { HostCallInto, Invocation } from '../../run/instances/invocations.ts';
import { invocationOf, unheardInvocation } from './answering.ts';
import type { Resident } from './resident.ts';
import type { Snapshot } from './snapshot/format.ts';

/** The invocation of the host's call `host` into `resident`, its answer going to `report`. */
export function hostInvocation(
  resident: Resident,
  host: HostCallInto,
  report: (answer: Answer) => void,
): Invocation {
  return invocationOf({ hears: hostHears, host }, hostAnswer(resident, host, report));
}

/**
 * How each call running in `resident` as `committed`, its last commit, is answered as it is read
 * back: as this world answered it at that commit, its caller still here; else a host's as one made
 * here is, to `report`, and any other by no one, its caller gone. If that commit is its panic, by no
 * one: the panic answered each caller hearing it, so a retry or termination answers none a second
 * time (§17.1).
 */
export function readBackCalls(
  resident: Resident,
  committed: Snapshot,
  report: (answer: Answer) => void,
): (future: number, host: HostCallInto | undefined) => Invocation {
  if (committed.status.kind === 'panicked') {
    return unheardInvocation;
  }
  return (future, host) =>
    resident.callsAtCommit.get(future) ??
    (host === undefined ? unheardInvocation() : hostInvocation(resident, host, report));
}

/** How the host's call `host` into `resident` is answered as it ends, to `report` at the commit. */
function hostAnswer(
  resident: Resident,
  { call, encoder }: HostCallInto,
  report: (answer: Answer) => void,
): (end: InvocationEnd) => void {
  return (end) => {
    if (end.kind !== 'returned') {
      const ended: Answer =
        end.kind === 'panicked'
          ? { call, kind: 'panicked', message: end.message, trace: end.trace }
          : { call, kind: 'unanswered' };
      resident.endings.push(() => report(ended));
      return;
    }
    const answer = answerOf(resident, call, () => resident.run.callInstance(encoder, [end.value]));
    resident.effects.push(() => report(answer));
  };
}

/** The answer of `call`, whose outcome `encode` writes as `Json` in `resident`. */
function answerOf(resident: Resident, call: string, encode: () => unknown): Answer {
  const { run, program } = resident;
  let encoded: Value;
  try {
    encoded = copied(encode() as Value);
  } catch (error) {
    return { call, kind: 'panicked', ...run.traces.panicOf(error) };
  }
  try {
    return {
      call,
      kind: 'returned',
      value: plainOfJson(encoded, jsonTypeOf(program.tables.types)),
    };
  } catch (error) {
    if (!(error instanceof JsonError)) {
      throw error;
    }
    return {
      call,
      kind: 'panicked',
      message: `JSON can't hold the outcome: ${error.message}`,
      trace: '',
    };
  }
}

/** A host hears the panic of the instance its call runs in, through the call's answer. */
const hostHears = (): boolean => true;
