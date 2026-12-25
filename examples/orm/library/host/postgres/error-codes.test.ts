/** What Postgres's errors come to, those a test's own server is hard to bring to among them. */

import { DatabaseError } from 'pg';
import { describe, expect, it } from 'vitest';
import { attempted, type Lost } from '../failures.ts';
import { refusalOf } from './error-codes.ts';

/** The failure a driver throws for an error of `code`, met before a commit or in one. */
const failureOf = (code: string, lost: Lost) => {
  const error = Object.assign(new DatabaseError('why', 0, 'error'), { code, constraint: 'rule' });
  return attempted(lost, refusalOf, () => Promise.reject(error)).catch(
    ({ failure }: { readonly failure: unknown }) => failure,
  );
};

describe('an error', () => {
  it.each([
    { code: '57P01', of: 'a server shutting down' },
    { code: '53100', of: 'a disk that is full' },
    { code: '25006', of: 'a server read-only since a failover' },
    { code: '58030', of: 'a disk failing' },
    { code: 'XX000', of: 'a bug of the server' },
    { code: '57014', of: 'a statement cancelled' },
    { code: '40003', of: 'a statement nobody knows the end of' },
  ])('of $of is a connection lost, before a commit or in it', async ({ code }) => {
    expect([await failureOf(code, 'unavailable'), await failureOf(code, 'uncertain')]).toEqual([
      { kind: 'unavailable', message: 'why' },
      { kind: 'uncertain', message: 'why' },
    ]);
  });

  it.each(['42P01', '2BP01', '25001', '55000', '22008', 'P0001'])(
    '%s is about the statement, in a commit too, which did not happen',
    async (code) => {
      expect(await failureOf(code, 'uncertain')).toEqual({ kind: 'invalid', message: 'why' });
    },
  );

  it.each([
    { code: '40001', failure: { kind: 'serialization' } },
    { code: '40P01', failure: { kind: 'serialization' } },
    { code: '55P03', failure: { kind: 'busy' } },
    { code: '23P01', failure: { kind: 'constraint', constraint: 'other', name: 'rule' } },
    { code: '23001', failure: { kind: 'constraint', constraint: 'foreignKey', name: 'rule' } },
  ])('$code is $failure.kind, in a commit too', async ({ code, failure }) => {
    expect(await failureOf(code, 'uncertain')).toEqual(failure);
  });
});
