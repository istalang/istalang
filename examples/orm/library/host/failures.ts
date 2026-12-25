/**
 * What a driver throws for what its database refuses, and how it comes to that: one policy for every driver, which
 * brings only what its own error codes mean.
 *
 * - **An error a driver doesn't know is taken as a connection lost.** It is most often the database in trouble (full,
 *   read-only, shutting down), and a write that may have happened is then tried again, where calling it refused would
 *   have its caller write again. So a driver lists every error about the statement itself: one it missed is tried
 *   again for ever.
 * - **Code of our own gone wrong is no failure of a database,** and is thrown as it is.
 */

/** What went wrong, as far as a caller can act on it. */
export type Failure =
  | { readonly kind: 'constraint'; readonly constraint: ConstraintKind; readonly name: string }
  /** The database refused the statement. */
  | { readonly kind: 'invalid'; readonly message: string }
  /** Another holds the database, or a part of it, past the time a statement may wait. */
  | { readonly kind: 'busy' }
  /** Two transactions the database couldn't put in an order; it undid this one. */
  | { readonly kind: 'serialization' }
  | { readonly kind: Lost; readonly message: string };

/**
 * A connection there isn't, or that was lost: `unavailable` before a commit began, `uncertain` while committing, which
 * may have happened.
 */
export type Lost = 'unavailable' | 'uncertain';

export type ConstraintKind = 'unique' | 'foreignKey' | 'notNull' | 'check' | 'other';

export class DriverError extends Error {
  readonly failure: Failure;

  constructor(failure: Failure, options?: ErrorOptions) {
    super('message' in failure ? failure.message : failure.kind, options);
    this.failure = failure;
  }
}

/** What a driver reads of an error of its database's. */
export interface Refusal {
  /** What its code means; undefined for one the driver doesn't know. */
  readonly kind: Exclude<Failure['kind'], Lost> | undefined;
  readonly message: string;
  /** The constraint broken, and as the database names it, where `kind` says one was. */
  readonly constraint?: ConstraintKind | undefined;
  readonly name?: string | undefined;
}

/**
 * What `work` gives. What it throws is a `DriverError` where `refusalOf` reads it, `lost` for a refusal of no kind
 * known; anything else is thrown on.
 */
export async function attempted<Result>(
  lost: Lost,
  refusalOf: (error: unknown) => Refusal | undefined,
  work: () => Result | Promise<Result>,
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    const refusal = refusalOf(error);
    if (refusal === undefined) {
      throw error;
    }
    throw new DriverError(failureOf(refusal, lost), { cause: error });
  }
}

function failureOf(
  { kind, message, constraint = 'other', name = '' }: Refusal,
  lost: Lost,
): Failure {
  switch (kind) {
    case 'constraint':
      return { kind, constraint, name };
    case 'busy':
    case 'serialization':
      return { kind };
    case 'invalid':
      return { kind, message };
    case undefined:
      return { kind: lost, message };
    default: {
      const unhandled: never = kind;
      return unhandled;
    }
  }
}

/** The failure of asking anything of a connection already let go of: another caller may hold it by now. */
export const letGoOf = () =>
  new DriverError({ kind: 'unavailable', message: 'The connection was let go of.' });
