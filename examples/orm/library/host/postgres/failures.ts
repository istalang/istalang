/**
 * What an error of Postgres's comes to, by its SQLSTATE (postgresql.org/docs/current/errcodes-appendix.html), a class of
 * two characters and a code of five.
 *
 * What isn't here says that the server, not the statement, is the trouble (it is shutting down, full, recovering, or
 * read-only after a failover), and is taken as a connection lost: a write that may have happened is then tried again,
 * where calling it refused would have its caller write again.
 */

import type { DatabaseError } from 'pg';
import type { ConstraintKind, Failure } from '../driver.ts';

type Known = 'constraint' | 'busy' | 'serialization' | 'invalid';

const kindOfClass: ReadonlyMap<string, Known> = new Map([
  ['0A', 'invalid'], // what this version can't do
  ['21', 'invalid'], // a row changed twice by one statement
  ['22', 'invalid'], // a value of no use to it
  ['23', 'constraint'],
  ['3F', 'invalid'], // no such schema
  ['42', 'invalid'], // SQL it can't read, naming what isn't there, or not allowed
  ['44', 'invalid'], // a view's check
  ['54', 'invalid'], // too big
  ['P0', 'invalid'], // a trigger's own refusal
]);

const kindOfCode: ReadonlyMap<string, Known> = new Map([
  ['08P01', 'invalid'], // as many parameters as it doesn't take
  ['25P02', 'invalid'], // a statement after one that failed
  ['40001', 'serialization'],
  ['40P01', 'serialization'], // a deadlock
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

/** `error` as a driver's failure, `lost` where it isn't about the statement. */
export function failureOf(error: DatabaseError, lost: 'unavailable' | 'uncertain'): Failure {
  const { code = '', message } = error;
  const kind = kindOfCode.get(code) ?? kindOfClass.get(code.slice(0, classLength));
  switch (kind) {
    case 'constraint':
      return {
        kind,
        constraint: constraintOfCode.get(code) ?? 'other',
        // `customers_email_key`, or the column where it is one column's rule, `customers.email`.
        name:
          error.column === undefined ? (error.constraint ?? '') : `${error.table}.${error.column}`,
      };
    case 'busy':
    case 'serialization':
      return { kind };
    case 'invalid':
      return { kind, message };
    default:
      return { kind: lost, message };
  }
}
