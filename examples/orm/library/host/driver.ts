/**
 * What each database implements (design.md §6). A driver knows nothing of tables, queries or
 * dialects' SQL, and converts no value: Istalang writes every cell as its dialect holds it and
 * reads each back.
 */

/** A value as a database takes and gives it; a whole number is a bigint, a float a number. */
export type Cell = null | boolean | bigint | number | string;

type Dialect = 'SQLite' | 'Postgres';

/** A database a program connects to. */
export interface Driver {
  readonly dialect: Dialect;
  readonly connect: () => Promise<Connection>;
  /** Ends every connection it keeps. */
  readonly close: () => Promise<void>;
}

/** What a statement gave: its rows, and how many rows it changed, or gave. */
export interface StatementResult {
  readonly rows: readonly (readonly Cell[])[];
  readonly changed: number;
}

/** A connection, used by one caller at a time. Every method throws a `DriverError` for what the database refuses. */
export interface Connection {
  /**
   * Runs one statement, its first parameter `1`; outside a transaction it is one of its own. A text holding two is
   * refused, neither run.
   */
  readonly execute: (text: string, parameters: readonly Cell[]) => Promise<StatementResult>;
  /** Starts a transaction, waiting for its turn where the database takes one writer at a time. */
  readonly begin: () => Promise<void>;
  readonly commit: () => Promise<void>;
  /** Lets the connection go, rolling back a transaction still open or waiting to begin. */
  readonly release: () => Promise<void>;
}
