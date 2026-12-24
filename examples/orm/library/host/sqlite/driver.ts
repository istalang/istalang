/**
 * SQLite as a driver, over Node's own `node:sqlite`, so it needs no package.
 *
 * - **A connection each.** Every caller gets a connection of its own, closed when let go of: what
 *   one sets (`pragma foreign_keys`) reaches no other, and in WAL mode a read waits for no writer.
 * - **Writers of this process take turns.** The library is synchronous, so a second `begin` waiting
 *   for the lock would stop the event loop, and with it the transaction holding it, until the
 *   timeout. Here it waits for its turn as a promise, and the timeout is for other processes alone.
 *   A program makes one driver per file for that.
 * - `begin immediate` takes the write lock at once: a transaction that read first and wrote later
 *   could fail halfway for a write another made in between.
 * - Integers are read as bigints, exact to 64 bits.
 */

import { DatabaseSync, type StatementResultingChanges } from 'node:sqlite';
import {
  type Cell,
  type Connection,
  type ConstraintKind,
  type Driver,
  DriverError,
  type Failure,
  type StatementResult,
} from '../driver.ts';

export interface SqliteOptions {
  /** How long a write waits for one of another process, in milliseconds. */
  readonly timeout?: number;
}

const defaultTimeout = 5000;

/** The database in the file at `path`, made if missing. */
export function sqliteDriver(
  path: string,
  { timeout = defaultTimeout }: SqliteOptions = {},
): Driver {
  if (path === '' || path === ':memory:') {
    // Each connection would open a database of its own.
    throw new Error('The SQLite driver needs a file: a database in memory has one connection.');
  }
  const turns = turnsOf();
  const open = new Set<Connection>();
  return {
    dialect: 'SQLite',
    connect: () =>
      attempted('unavailable', () => {
        const database = new DatabaseSync(path, { timeout, enableForeignKeyConstraints: true });
        database.exec('pragma journal_mode = wal');
        const connection = connectionOver(database, turns, () => open.delete(connection));
        open.add(connection);
        return connection;
      }),
    close: async () => {
      await Promise.all([...open].map((connection) => connection.release()));
    },
  };
}

type Turns = ReturnType<typeof turnsOf>;

/** Turns taken one after another: `next` settles with what ends the caller's once it is theirs. */
function turnsOf() {
  let last = Promise.resolve();
  return {
    next: async (): Promise<() => void> => {
      const before = last;
      const { promise, resolve } = Promise.withResolvers<void>();
      last = promise;
      await before;
      return resolve;
    },
  };
}

function connectionOver(database: DatabaseSync, turns: Turns, released: () => void): Connection {
  let endTurn: (() => void) | undefined;
  const ended = () => {
    endTurn?.();
    endTurn = undefined;
  };
  const rollback = () => {
    try {
      if (database.isTransaction) {
        database.exec('rollback');
      }
    } finally {
      ended();
    }
  };
  return {
    execute: (text, parameters) =>
      attempted('unavailable', () => executed(database, text, parameters)),
    begin: async () => {
      const end = await turns.next();
      try {
        await attempted('unavailable', () => {
          if (!database.isOpen) {
            throw new DriverError({
              kind: 'unavailable',
              message: 'The connection was let go of.',
            });
          }
          database.exec('begin immediate');
        });
      } catch (error) {
        end();
        throw error;
      }
      endTurn = end;
    },
    commit: async () => {
      await attempted('uncertain', () => database.exec('commit'));
      ended();
    },
    release: () =>
      attempted('unavailable', () => {
        if (!database.isOpen) {
          return;
        }
        released();
        try {
          rollback();
        } finally {
          database.close();
        }
      }),
  };
}

function executed(
  database: DatabaseSync,
  text: string,
  parameters: readonly Cell[],
): StatementResult {
  const statement = database.prepare(text);
  statement.setReadBigInts(true);
  // The library's types know no boolean, which SQLite has none of: Istalang sends 0 or 1.
  const given = parameters as readonly Exclude<Cell, boolean>[];
  if (statement.columns().length === 0) {
    const { changes }: StatementResultingChanges = statement.run(...given);
    return { rows: [], changed: Number(changes) };
  }
  statement.setReturnArrays(true);
  const rows = statement.all(...given) as unknown as readonly (readonly Cell[])[];
  return { rows, changed: rows.length };
}

/** What `work` gives; what SQLite throws as a `DriverError`, a file it can't use being `lost`. */
async function attempted<Result>(
  lost: 'unavailable' | 'uncertain',
  work: () => Result,
): Promise<Result> {
  try {
    // Awaited, so a throw rejects the caller's promise like every other driver's failures.
    return await Promise.resolve(work());
  } catch (error) {
    if (isSqliteError(error)) {
      throw new DriverError(failureOf(error, lost), { cause: error });
    }
    throw error;
  }
}

interface SqliteError extends Error {
  /** SQLite's extended result code, whose low byte is the primary one. */
  readonly errcode: number;
}

const isSqliteError = (error: unknown): error is SqliteError =>
  error instanceof Error && 'code' in error && error.code === 'ERR_SQLITE_ERROR';

/** How many extended result codes each primary one has room for (sqlite.org/rescode.html). */
const extendedCodes = 256;

/**
 * What a primary result code comes to. Any other says that the file, not the statement, is the
 * trouble (it is read-only, full, locked away or damaged), and is taken as a connection lost: a
 * write that may have happened is then tried again, where calling it refused would have its caller
 * write again.
 */
const kindOfCode: Readonly<Record<number, 'constraint' | 'busy' | 'invalid'>> = {
  1: 'invalid', // SQL it can't read, or naming what isn't there
  5: 'busy', // busy
  6: 'busy', // locked
  18: 'invalid', // a value too big
  19: 'constraint',
  20: 'invalid', // a value of another type
  25: 'invalid', // a parameter that isn't there
};

/** The constraint an extended result code names. */
const constraintOfCode: Readonly<Record<number, ConstraintKind>> = {
  275: 'check',
  787: 'foreignKey',
  1299: 'notNull',
  1555: 'unique', // the primary key
  2067: 'unique',
  2579: 'unique', // the row id
};

function failureOf({ errcode, message }: SqliteError, lost: 'unavailable' | 'uncertain'): Failure {
  switch (kindOfCode[errcode % extendedCodes]) {
    case 'constraint':
      return {
        kind: 'constraint',
        constraint: constraintOfCode[errcode] ?? 'other',
        // `UNIQUE constraint failed: users.mail`; a foreign key's names nothing.
        name: message.split(': ').slice(1).join(': '),
      };
    case 'busy':
      return { kind: 'busy' };
    case 'invalid':
      return { kind: 'invalid', message };
    default:
      return { kind: lost, message };
  }
}
