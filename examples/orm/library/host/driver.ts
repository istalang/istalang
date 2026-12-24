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
  /** Runs one statement, its first parameter `1`; outside a transaction it is one of its own. */
  readonly execute: (text: string, parameters: readonly Cell[]) => Promise<StatementResult>;
  /** Starts a transaction no other can write beside, waiting for its turn. */
  readonly begin: () => Promise<void>;
  readonly commit: () => Promise<void>;
  readonly rollback: () => Promise<void>;
  /** Lets the connection go, rolling back a transaction still open or waiting to begin. */
  readonly release: () => Promise<void>;
}

/** What went wrong, as far as a caller can act on it. */
export type Failure =
  | { readonly kind: 'constraint'; readonly constraint: ConstraintKind; readonly name: string }
  /** The database refused the statement. */
  | { readonly kind: 'invalid'; readonly message: string }
  /** Another process held the database past the driver's timeout. */
  | { readonly kind: 'busy' }
  /** Two transactions the database couldn't put in an order; it undid this one. */
  | { readonly kind: 'serialization' }
  /** There is no connection, or it was lost before a commit began. */
  | { readonly kind: 'unavailable'; readonly message: string }
  /** The connection was lost while committing, which may have happened. */
  | { readonly kind: 'uncertain'; readonly message: string };

export type ConstraintKind = 'unique' | 'foreignKey' | 'notNull' | 'check' | 'other';

export class DriverError extends Error {
  readonly failure: Failure;

  constructor(failure: Failure, options?: ErrorOptions) {
    super('message' in failure ? failure.message : failure.kind, options);
    this.failure = failure;
  }
}
