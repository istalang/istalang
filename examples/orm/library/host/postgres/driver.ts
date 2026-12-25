/**
 * Postgres as a driver, over `pg` and its pool of connections.
 *
 * - **Every statement is sent alone,** by the extended protocol, whether it has parameters or not: one text is never two
 *   statements.
 * - **A connection lost while its caller holds it** is told by the next thing asked of it. `pg` also emits it, and an
 *   event nobody hears ends the process, so it is heard here.
 * - **A `commit` can answer `ROLLBACK`,** without an error, for a transaction a statement failed in: an error here.
 * - **A connection goes back to the pool only once its transaction is rolled back,** else it is closed, which has
 *   Postgres roll it back.
 */

import {
  type CustomTypesConfig,
  DatabaseError,
  Pool,
  type PoolClient,
  type QueryArrayResult,
} from 'pg';
import { type Cell, type Connection, type Driver, DriverError } from '../driver.ts';
import { failureOf } from './failures.ts';

export interface PostgresOptions {
  /** How many connections it keeps at most, one for each transaction open at once. */
  readonly connections?: number;
  /** How long to wait for a connection, in milliseconds, one of a pool all in use too. */
  readonly timeout?: number;
}

const defaultConnections = 10;
const defaultTimeout = 10_000;

/** The database at `url`, `postgres://…`, connected to only once asked. */
export function postgresDriver(
  url: string,
  { connections = defaultConnections, timeout = defaultTimeout }: PostgresOptions = {},
): Driver {
  const pool = new Pool({
    connectionString: url,
    max: connections,
    connectionTimeoutMillis: timeout,
    // Without it, a connection whose other end is gone without a word is waited on for ever.
    keepAlive: true,
    types: { getTypeParser } satisfies CustomTypesConfig,
  });
  // One lost while no one held it, which the pool has let go of already.
  pool.on('error', () => undefined);
  pool.on('connect', (client) => client.on('error', () => undefined));
  const held = new Set<PoolClient>();
  return {
    dialect: 'Postgres',
    connect: async () => {
      const client = await attempted('unavailable', () => pool.connect());
      held.add(client);
      return connectionOver(client, (isUsable) => {
        if (held.delete(client)) {
          client.release(!isUsable);
        }
      });
    },
    close: async () => {
      for (const client of held) {
        client.release(true);
      }
      held.clear();
      await pool.end();
    },
  };
}

function connectionOver(client: PoolClient, letGo: (isUsable: boolean) => void): Connection {
  let isReleased = false;
  // From before its `begin` is sent until its end is known, so a release in between rolls it back.
  let isInTransaction = false;
  const asked = (
    lost: 'unavailable' | 'uncertain',
    text: string,
    values: readonly Cell[] = [],
  ): Promise<QueryArrayResult<Cell[]>> => {
    if (isReleased) {
      // It may be another caller's by now.
      const failure = { kind: 'unavailable', message: 'The connection was let go of.' } as const;
      return Promise.reject(new DriverError(failure));
    }
    // `queryMode` is one its types don't know yet, so it stands in a value, not in the call.
    const query = {
      text,
      values: [...values],
      rowMode: 'array',
      queryMode: 'extended',
    } as const;
    return attempted(lost, () => client.query<Cell[]>(query));
  };
  return {
    execute: async (text, parameters) => {
      const { rows, rowCount } = await asked('unavailable', text, parameters);
      return { rows, changed: rowCount ?? 0 };
    },
    begin: async () => {
      isInTransaction = true;
      await asked('unavailable', 'begin');
    },
    commit: async () => {
      const { command } = await asked('uncertain', 'commit');
      isInTransaction = false;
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
      const rolledBack = isInTransaction ? asked('unavailable', 'rollback') : Promise.resolve();
      isReleased = true;
      letGo(
        await rolledBack.then(
          () => true,
          () => false,
        ),
      );
    },
  };
}

/** What `work` gives; what Postgres refuses, or `pg` can't reach it for, as a `DriverError`. */
async function attempted<Result>(
  lost: 'unavailable' | 'uncertain',
  work: () => Promise<Result>,
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof DatabaseError) {
      throw new DriverError(failureOf(error, lost), { cause: error });
    }
    if (error instanceof Error && !isOwnMistake(error)) {
      throw new DriverError({ kind: lost, message: messageOf(error) }, { cause: error });
    }
    throw error;
  }
}

/** Whether `error` tells of code gone wrong; `pg` gives every trouble with a connection as a plain `Error` or the system's. */
const isOwnMistake = (error: Error) =>
  [TypeError, RangeError, ReferenceError, SyntaxError].some((kind) => error instanceof kind);

/** What `error` says; one of several addresses tried says nothing itself. */
const messageOf = (error: Error): string =>
  error instanceof AggregateError
    ? error.errors.map((each) => (each instanceof Error ? each.message : String(each))).join('; ')
    : error.message;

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
