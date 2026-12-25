/** What Postgres's errors come to, those a test's own server is hard to bring to among them. */

import { DatabaseError } from 'pg';
import { describe, expect, it } from 'vitest';
import { failureOf } from './failures.ts';

const errorOf = (code: string, about: Partial<DatabaseError> = {}) =>
  Object.assign(new DatabaseError('why', 0, 'error'), { code, ...about });

describe('an error', () => {
  it.each([
    { code: '57P01', of: 'a server shutting down' },
    { code: '53100', of: 'a disk that is full' },
    { code: '25006', of: 'a server read-only since a failover' },
    { code: '58030', of: 'a disk failing' },
    { code: 'XX000', of: 'a bug of the server' },
    { code: '40003', of: 'a statement nobody knows the end of' },
  ])('of $of is a connection lost, before a commit or in it', ({ code }) => {
    expect(failureOf(errorOf(code), 'unavailable')).toEqual({
      kind: 'unavailable',
      message: 'why',
    });
    expect(failureOf(errorOf(code), 'uncertain')).toEqual({ kind: 'uncertain', message: 'why' });
  });

  it.each([
    { code: '42P01', failure: { kind: 'invalid', message: 'why' } },
    { code: '22008', failure: { kind: 'invalid', message: 'why' } },
    { code: 'P0001', failure: { kind: 'invalid', message: 'why' } },
    { code: '40001', failure: { kind: 'serialization' } },
    { code: '40P01', failure: { kind: 'serialization' } },
    { code: '55P03', failure: { kind: 'busy' } },
    { code: '23P01', failure: { kind: 'constraint', constraint: 'other', name: 'rule' } },
    { code: '23001', failure: { kind: 'constraint', constraint: 'foreignKey', name: 'rule' } },
  ])('$code says the same in a commit, which did not happen', ({ code, failure }) => {
    expect(failureOf(errorOf(code, { constraint: 'rule' }), 'uncertain')).toEqual(failure);
  });
});
