/**
 * Postgres as a driver, over `pg` and its pool of connections.
 *
 * - **Every statement is sent alone,** by the extended protocol, whether it has parameters or not: one text is never two
 *   statements.
 * - **A connection lost while its caller holds it** is told by the next thing asked of it. `pg` also emits it, and an
 *   event nobody hears ends the process, so it is heard here.
 * - **A `commit` can answer `ROLLBACK`,** without an error, for a transaction a statement failed in: an error here.
 * - **A connection goes back to the pool as it came:** whatever its caller ran, a `begin` of its own or a `set` too, is
 *   rolled back and discarded, two short trips to the server for each caller. One that can't be is closed.
 */

import { type CustomTypesConfig, Pool, type PoolClient, type QueryArrayResult } from 'pg';
import type { Cell, Connection, Driver } from '../driver.ts';
import { attempted, DriverError, type Lost, letGoOf } from '../failures.ts';
import { refusalOf } from './error-codes.ts';

export interface PostgresOptions {
  /** How many connections it keeps at most, one for each transaction open at once. */
  readonly connections?: number;
  /** How long to wait for a connection, in milliseconds, one of a pool all in use too. */
  readonly timeout?: number;
}

const defaultConnections = 10;
const defaultTimeout = 10_000;
/** How long a connection is silent before the system asks whether its other end is there, in milliseconds. */
const askedAfter = 10_000;

/** The database at `url`, `postgres://…`, connected to only once asked. */
export function postgresDriver(
  url: string,
  { connections = defaultConnections, timeout = defaultTimeout }: PostgresOptions = {},
): Driver {
  const pool = new Pool({
    connectionString: url,
    max: connections,
    connectionTimeoutMillis: timeout,
    // Has the system ask after a server gone silent, within minutes; its own wait before it does is hours.
    keepAlive: true,
    keepAliveInitialDelayMillis: askedAfter,
    types: { getTypeParser } satisfies CustomTypesConfig,
  });
  // One lost while no one held it, which the pool has let go of already.
  pool.on('error', () => undefined);
  pool.on('connect', (client) => client.on('error', () => undefined));
  const held = new Set<PoolClient>();
  let closed: Promise<void> | undefined;
  return {
    dialect: 'Postgres',
    connect: async () => {
      const client = await attempted('unavailable', refusalOf, () => pool.connect());
      held.add(client);
      return connectionOver(client, (isUsable) => {
        if (held.delete(client)) {
          client.release(!isUsable);
        }
      });
    },
    close: () => {
      for (const client of held) {
        client.release(true);
      }
      held.clear();
      closed ??= pool.end();
      return closed;
    },
  };
}

function connectionOver(client: PoolClient, letGo: (isUsable: boolean) => void): Connection {
  let isReleased = false;
  /** Settles once the last statement sent has ended: `pg` takes one at a time. */
  let last: Promise<unknown> = Promise.resolve();
  const sent = (
    lost: Lost,
    text: string,
    values: readonly Cell[] = [],
  ): Promise<QueryArrayResult<Cell[]>> => {
    // `queryMode` is one its types don't know yet, so it stands in a value, not in the call.
    const query = {
      text,
      values: [...values],
      rowMode: 'array',
      queryMode: 'extended',
    } as const;
    const answer = last.then(() => attempted(lost, refusalOf, () => client.query<Cell[]>(query)));
    last = answer.catch(() => undefined);
    return answer;
  };
  const asked: typeof sent = (...statement) =>
    isReleased ? Promise.reject(letGoOf()) : sent(...statement);
  return {
    execute: async (text, parameters) => {
      const { rows, rowCount } = await asked('unavailable', text, parameters);
      return { rows, changed: rowCount ?? 0 };
    },
    begin: async () => {
      await asked('unavailable', 'begin');
    },
    commit: async () => {
      const { command } = await asked('uncertain', 'commit');
      if (command !== 'COMMIT') {
        throw new DriverError({
          kind: 'invalid',
          message: 'A statement of the transaction failed, so its commit rolled it back.',
        });
      }
    },
    release: async () => {
      if (isReleased) {
        return;
      }
      isReleased = true;
      const cleaned = sent('unavailable', 'rollback').then(() =>
        sent('unavailable', 'discard all'),
      );
      letGo(
        await cleaned.then(
          () => true,
          () => false,
        ),
      );
    },
  };
}

/** The types Postgres gives in their own form, by oid (pg_type.dat); every other is its text. */
const cellOfType: Readonly<Record<number, (text: string) => Cell>> = {
  16: (text) => text === 't', // boolean
  20: BigInt, // bigint
  21: BigInt, // smallint
  23: BigInt, // integer
  700: Number, // real
  701: Number, // double precision
};

const asText = (text: string): Cell => text;

const getTypeParser = (oid: number) => cellOfType[oid] ?? asText;
