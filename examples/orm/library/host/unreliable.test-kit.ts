/**
 * A driver a test interrupts, over a real one. Every call of it and its connections is a step, counted as it begins, so a
 * test can break each step of a write in turn (`interrupt`), however many there are.
 */

import type { Connection, Driver } from './driver.ts';
import { DriverError, type Lost } from './failures.ts';

/** A call asked of a driver or of a connection it made. */
export interface Step {
  /** Which it is of all the driver's steps, the first being 1. */
  readonly at: number;
  readonly call: 'connect' | keyof Connection;
  /** The statement of an `execute`. */
  readonly text: string;
}

/** What becomes of a step, before it happens or after: the other side of it is what the database sees. */
export interface Interruption {
  readonly when: 'before' | 'after';
  /** Runs there; the step goes on once what it gives settles, and fails as it does. */
  readonly by: () => unknown;
}

export interface Unreliable extends Driver {
  /** How many steps there were. */
  steps: number;
  /** What becomes of each step, asked as it begins; undefined for one that goes on undisturbed. */
  interrupt: ((step: Step) => Interruption | undefined) | undefined;
  /** How many connections to refuse from now on. */
  refuse: number;
  /** How many connections were asked for. */
  asked: number;
  /** How many connections made are not let go of yet. */
  held: number;
}

export function unreliable(driver: Driver): Unreliable {
  const stepped = async <Given>(
    { call, text = '' }: { readonly call: Step['call']; readonly text?: string },
    work: () => Promise<Given>,
  ): Promise<Given> => {
    state.steps += 1;
    const interruption = state.interrupt?.({ at: state.steps, call, text });
    if (interruption?.when === 'before') {
      await interruption.by();
    }
    const given = await work();
    if (interruption?.when === 'after') {
      await interruption.by();
    }
    return given;
  };
  const over = (connection: Connection): Connection => ({
    begin: () => stepped({ call: 'begin' }, connection.begin),
    execute: (text, parameters) =>
      stepped({ call: 'execute', text }, () => connection.execute(text, parameters)),
    commit: () => stepped({ call: 'commit' }, connection.commit),
    release: () =>
      stepped({ call: 'release' }, async () => {
        await connection.release();
        state.held -= 1;
      }),
  });
  const state: Unreliable = {
    ...driver,
    steps: 0,
    interrupt: undefined,
    refuse: 0,
    asked: 0,
    held: 0,
    connect: async () => {
      state.asked += 1;
      if (state.refuse > 0) {
        state.refuse -= 1;
        throw lost('unavailable');
      }
      let made: Connection | undefined;
      try {
        return await stepped({ call: 'connect' }, async () => {
          made = await driver.connect();
          state.held += 1;
          return over(made);
        });
      } catch (error) {
        // Its caller never had it, as where a driver loses one it is still making.
        await made?.release();
        state.held -= made === undefined ? 0 : 1;
        throw error;
      }
    },
  };
  return state;
}

/** The first step `found` holds of is interrupted, and no other. */
export function once(
  found: (step: Step) => boolean,
  interruption: Interruption,
): NonNullable<Unreliable['interrupt']> {
  let isDone = false;
  return (step) => {
    if (isDone || !found(step)) {
      return;
    }
    isDone = true;
    return interruption;
  };
}

/** A connection lost at a step: what its caller is told, `uncertain` of a commit. */
export function lost(kind: Lost): DriverError {
  return new DriverError({ kind, message: 'The connection was lost.' });
}
