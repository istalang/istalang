/**
 * The library's externs (running/externs.ista) over the drivers of a program's databases.
 *
 * - **A failure is the transaction's.** The first one is kept here, one place for every driver, and
 *   is all the session gives from then on, its commit included, which rolls back. SQLite alone
 *   would keep the rest of a transaction whose failed statement was ignored, and Postgres would
 *   drop it and call that a commit. Rejected: a savepoint per statement.
 * - **A committed session is over** for good, so a statement run late is refused
 *   rather than committed alone.
 * - A handle is a text the program holds as it is; what it stands for stays here.
 */

import type { Cell, Connection, Driver, StatementResult } from './driver.ts';
import { DriverError, type Failure } from './failures.ts';

/** `sql/errors.ista`'s `DbError`, as JSON. */
type DbError = { readonly _type: string } & Readonly<Record<string, string>>;

/** Istalang's `Result`, as JSON. */
type Outcome =
  | { readonly _type: 'Ok'; readonly value: unknown }
  | { readonly _type: 'Err'; readonly error: DbError };

const ok = (value: unknown = null): Outcome => ({ _type: 'Ok', value });
const err = (error: DbError): Outcome => ({ _type: 'Err', error });

/** Externs by key, as a runtime binds them. */
type Externs = Readonly<Record<string, (...arguments_: never[]) => unknown>>;

/** What the runtime tells an extern about its call, as far as `connect` asks: whether anyone still waits for it. */
interface Call {
  readonly resolver: () => {
    readonly tryResolve: (value: unknown) => boolean;
    readonly onCancel: (callback: () => void) => void;
  };
}

/** The program's databases by name: `main` is its `extern db`, any other an extern it declares itself. */
export type Databases = { readonly main: Driver } & Readonly<Record<string, Driver>>;

/** The library's externs over `databases`, keyed as its own package sees them. */
export function databaseExterns(databases: Databases): Externs {
  const sessions = sessionTable();
  return {
    // Read when the program asks, so one that never does needs no address (environment.ts).
    '/pkg/running/database.db': () => ({
      name: 'main',
      dialect: { _type: databases.main.dialect },
    }),
    [`${module}.connect(String)`]: async (name: string, call: Call): Promise<void> => {
      const driver = databases[name];
      if (driver === undefined) {
        throw new Error(`The host has no database named '${name}'.`);
      }
      const { tryResolve, onCancel } = call.resolver();
      let made: string | undefined;
      // A connection made for a caller gone meanwhile has nobody to let it go, one it was told of but never got too.
      const unused = () => {
        if (made !== undefined) {
          sessions.release(made);
        }
      };
      onCancel(unused);
      const outcome = await outcomeOf(async () => {
        made = sessions.opened(await driver.connect());
        return made;
      });
      if (!tryResolve(outcome)) {
        unused();
      }
    },
    [`${module}.begin(${module}.Session)`]: (handle: string) =>
      sessions.over(handle, ({ connection }) => connection.begin()),
    [`${module}.execute(${module}.Session, String, /std/prelude.Array</std/json.Json>)`]: (
      handle: string,
      text: string,
      parameters: readonly Cell[],
    ) =>
      sessions.over(handle, async ({ connection }) =>
        readable(await connection.execute(text, parameters)),
      ),
    [`${module}.fail(${module}.Session, /pkg/sql/errors.DbError)`]: sessions.fail,
    [`${module}.failureOf(${module}.Session)`]: (handle: string) =>
      sessions.of(handle).failure ?? null,
    [`${module}.commit(${module}.Session)`]: (handle: string) =>
      sessions.over(handle, async (session) => {
        await session.connection.commit();
        session.isOver = true;
      }),
    [`${module}.dispose(${module}.Session)`]: sessions.release,
  };
}

const module = '/pkg/running/externs';

/** `result`, refused where it holds a number JSON has no text for: SQLite computes an infinity where Postgres refuses. */
function readable(result: StatementResult): StatementResult {
  const past = result.rows
    .flat()
    .find((cell) => typeof cell === 'number' && !Number.isFinite(cell));
  if (past !== undefined) {
    const message = `the statement gives ${String(past)}, which is no number a row holds`;
    throw new DriverError({ kind: 'invalid', message });
  }
  return result;
}

interface Session {
  readonly connection: Connection;
  /** What failed its transaction first. */
  failure: DbError | undefined;
  /** Whether its transaction committed. */
  isOver: boolean;
}

/** The sessions a program holds, by the handles it holds them by. */
function sessionTable() {
  const sessions = new Map<string, Session>();
  let made = 0;
  const of = (handle: string): Session => {
    const session = sessions.get(handle);
    if (session === undefined) {
      throw new Error(`The session ${handle} was let go of.`);
    }
    return session;
  };
  const fail = (handle: string, error: DbError): null => {
    of(handle).failure ??= error;
    return null;
  };
  /** What `work` gives over the session, unless its transaction failed; what fails it is kept. */
  const over = async (
    handle: string,
    work: (session: Session) => Promise<unknown>,
  ): Promise<Outcome> => {
    const session = of(handle);
    if (session.failure !== undefined) {
      return err(session.failure);
    }
    if (session.isOver) {
      return err(invalid('The transaction is over: what comes after its commit needs another.'));
    }
    const outcome = await outcomeOf(() => work(session));
    if (outcome._type === 'Err') {
      session.failure ??= outcome.error;
    }
    return outcome;
  };
  return {
    of,
    fail,
    over,
    /** The handle of a session over `connection`. */
    opened: (connection: Connection): string => {
      made += 1;
      const handle = String(made);
      sessions.set(handle, { connection, failure: undefined, isOver: false });
      return handle;
    },
    release: (handle: string): null => {
      const { connection } = of(handle);
      sessions.delete(handle);
      // Nothing waits for it: a connection that can't be let go of is lost, its transaction with it.
      connection.release().catch(() => undefined);
      return null;
    },
  };
}

const invalid = (message: string): DbError => ({ _type: 'Invalid', message });

/** What `work` gives as a `Result`; a failure of the database's is an `Err`, any other a bug. */
async function outcomeOf(work: () => Promise<unknown>): Promise<Outcome> {
  try {
    return ok((await work()) ?? null);
  } catch (error) {
    if (error instanceof DriverError) {
      return err(dbErrorOf(error.failure));
    }
    throw error;
  }
}

function dbErrorOf(failure: Failure): DbError {
  switch (failure.kind) {
    case 'constraint':
      return { _type: 'Constraint', kind: failure.constraint, name: failure.name };
    case 'invalid':
      return invalid(failure.message);
    // The two that say no more than that the transaction may be tried again.
    case 'busy':
    case 'serialization':
      return { _type: 'Busy' };
    case 'unavailable':
      return { _type: 'Unavailable', message: failure.message };
    case 'uncertain':
      return { _type: 'Uncertain', message: failure.message };
    default: {
      const unhandled: never = failure;
      return unhandled;
    }
  }
}
