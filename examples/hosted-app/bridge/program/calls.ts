/**
 * Running a world's program: one call in an instance (`callIn`), as the server runs a context's and a
 * tab a view's door, and a live start (`liveOutcome`), as a query, a page's `load` or a rule runs.
 * One way each, so how far a call got reads alike everywhere (`Outcome`).
 */

import { decodeJson } from 'istalang/json';
import { Refusal } from 'istalang/refusal';
import type { Json, Outcome } from '../contract.ts';
import type { deploy, HostExterns, World } from './world.ts';

/**
 * What the function `key` gives `args`, started live: how far it got. The app's panic is an outcome,
 * and so is the runtime refusing what it was given (an argument that doesn't fit, say); a host extern
 * that throws throws on.
 */
export async function liveOutcome(
  world: World,
  key: string,
  args: readonly unknown[],
  externs: HostExterns,
): Promise<Outcome> {
  try {
    const ended = await world.build.live.start({
      function: key,
      arguments: args,
      externs,
      clock: world.clock,
      seed: world.seed,
    });
    return ended.kind === 'finished'
      ? { _type: 'Returned', value: decodeJson(ended.text) as Json }
      : { _type: 'Panicked' };
  } catch (error) {
    if (error instanceof Refusal) {
      return { _type: 'Refused', why: error.message };
    }
    throw error;
  }
}

/** One call of `start` over `args` in an instance (made, if `create`). */
export interface InstanceCall {
  readonly start: string;
  readonly args: readonly unknown[];
  readonly create?: boolean;
}

/** What runs a call: a world's program, deployed over a store, and the externs it is bound to. */
interface Running {
  readonly world: World;
  readonly program: ReturnType<typeof deploy>;
  readonly externs: HostExterns;
}

/** How far a call got, from the runtime's answer to it; none is a call still running. */
function outcomeOf(
  answer: { readonly kind: string; readonly value?: unknown } | undefined,
): Outcome {
  if (answer === undefined) {
    return { _type: 'Running' };
  }
  return answer.kind === 'returned'
    ? { _type: 'Returned', value: answer.value as Json }
    : { _type: 'Panicked' };
}

/** `call` run in `instance`, on the world's clock: how far it got, and what its activation spawned. */
export async function callIn(
  { world, program, externs }: Running,
  instance: string,
  call: InstanceCall,
): Promise<{ readonly outcome: Outcome; readonly spawned: readonly string[] }> {
  const id = `c${world.nextId()}`;
  const { answers, spawned } = await program.activate(instance, {
    call: { id, start: call.start, arguments: call.args, create: call.create ?? false },
    externs,
    now: world.clock.now(),
  });
  return { outcome: outcomeOf(answers.find((each) => each.call === id)), spawned };
}
