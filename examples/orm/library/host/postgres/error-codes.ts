/**
 * What an error of `pg`'s says, Postgres's own by its SQLSTATE (postgresql.org/docs/current/errcodes-appendix.html), a
 * class of two characters and a code of five.
 *
 * Every class about the statement, its values or the transaction's use is here. Left out are those about the server or
 * the way to it (08, 28, 3D, 53, 57, 58, XX), whose errors are a connection lost (../failures.ts), and one that could be
 * either: 57014, a statement cancelled, by the server's `statement_timeout` or by hand. The insert of a write's key may
 * be what ran out of time, waiting for a run about to commit, so it is tried again, never given up on.
 */

import { DatabaseError } from 'pg';
import type { ConstraintKind, Refusal } from '../failures.ts';

type Kind = NonNullable<Refusal['kind']>;

const invalidClasses = [
  ...[
    '09',
    '0A',
    '0B',
    '0F',
    '0L',
    '0P',
    '0Z',
    '20',
    '21',
    '22',
    '24',
    '26',
    '27',
    '2B',
    '2D',
    '2F',
  ],
  ...['34', '38', '39', '3B', '3F', '42', '44', '54', 'P0'],
];

const kindOfClass: ReadonlyMap<string, Kind> = new Map([
  ...invalidClasses.map((each) => [each, 'invalid'] as const),
  ['23', 'constraint'],
]);

const kindOfCode: ReadonlyMap<string, Kind> = new Map([
  ['08P01', 'invalid'], // as many parameters as it doesn't take
  ['25001', 'invalid'], // what no transaction may hold, such as `vacuum`
  ['25P01', 'invalid'], // what only a transaction may
  ['25P02', 'invalid'], // a statement after one that failed
  ['40001', 'serialization'],
  ['40P01', 'serialization'], // a deadlock
  ['55000', 'invalid'], // what isn't ready for it, such as a sequence not used yet
  ['55P03', 'busy'], // a lock not free in time
]);

const constraintOfCode: ReadonlyMap<string, ConstraintKind> = new Map([
  ['23001', 'foreignKey'], // `on delete restrict`
  ['23502', 'notNull'],
  ['23503', 'foreignKey'],
  ['23505', 'unique'],
  ['23514', 'check'],
]);

const classLength = 2;

/**
 * What `error` says. `pg` gives every trouble with a connection as a plain `Error` or the system's, of no code known;
 * undefined for one of the kinds JavaScript throws, code of ours gone wrong.
 */
export function refusalOf(error: unknown): Refusal | undefined {
  if (error instanceof DatabaseError) {
    const { code = '', message, table, column, constraint } = error;
    return {
      kind: kindOfCode.get(code) ?? kindOfClass.get(code.slice(0, classLength)),
      message,
      constraint: constraintOfCode.get(code),
      // `customers_email_key`, or the column where it is one column's rule, `customers.email`.
      name: column === undefined ? constraint : `${table}.${column}`,
    };
  }
  return error instanceof Error && !isOwnMistake(error)
    ? { kind: undefined, message: messageOf(error) }
    : undefined;
}

const isOwnMistake = (error: Error) =>
  [TypeError, RangeError, ReferenceError, SyntaxError].some((kind) => error instanceof kind);

/** What `error` says; one of several addresses tried says nothing itself. */
const messageOf = (error: Error): string =>
  error instanceof AggregateError
    ? error.errors.map((each) => (each instanceof Error ? each.message : String(each))).join('; ')
    : error.message;
