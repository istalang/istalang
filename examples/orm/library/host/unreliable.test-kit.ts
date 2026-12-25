/** A driver whose connection a test loses when it says so, over a real one. */

import type { Connection, Driver } from './driver.ts';
import { DriverError, type Lost } from './failures.ts';

export interface Unreliable extends Driver {
  /** How many connections to refuse from now on. */
  refuse: number;
  /**
   * When the next commit loses its connection, before it happens or after, and how many connections
   * the database then refuses before it is back.
   */
  loses: { readonly when: 'before' | 'after'; readonly thenRefuses: number } | undefined;
  /** What a statement holds that is to find the connection lost, once. */
  breaksAt: string | undefined;
  /** Whether the next commit happens and never answers, as when the process dies there. */
  dies: boolean;
  /** How many connections were asked for. */
  asked: number;
  /** Hears of each connection asked for, which is made once what it gives is settled. */
  hears: ((asked: number) => unknown) | undefined;
}

const lost = (kind: Lost) => new DriverError({ kind, message: 'The connection was lost.' });

export function unreliable(driver: Driver): Unreliable {
  const over = (connection: Connection): Connection => ({
    ...connection,
    execute: (text, parameters) => {
      if (state.breaksAt !== undefined && text.includes(state.breaksAt)) {
        state.breaksAt = undefined;
        return Promise.reject(lost('unavailable'));
      }
      return connection.execute(text, parameters);
    },
    commit: async () => {
      const { loses, dies } = state;
      state.loses = undefined;
      state.dies = false;
      if (loses?.when !== 'before') {
        await connection.commit();
      }
      if (dies) {
        await new Promise(() => undefined);
      }
      if (loses !== undefined) {
        state.refuse = loses.thenRefuses;
        throw lost('uncertain');
      }
    },
  });
  const state: Unreliable = {
    ...driver,
    refuse: 0,
    loses: undefined,
    breaksAt: undefined,
    dies: false,
    asked: 0,
    hears: undefined,
    connect: async () => {
      state.asked += 1;
      await state.hears?.(state.asked);
      if (state.refuse > 0) {
        state.refuse -= 1;
        throw lost('unavailable');
      }
      return over(await driver.connect());
    },
  };
  return state;
}
