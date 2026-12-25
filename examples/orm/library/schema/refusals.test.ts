/** What doesn't compile (design.md §2, §3): a bad table at its constant, an insert at the row it is given. */

import { describe, expect, it } from 'vitest';
import { errorsOf } from '../library.test-kit.ts';

const header = `
from './schema/annotations' import DefaultValue, PrimaryKey, References, target
from './schema/table' import generated, Schema, tableOf
from './statements/insert' import Conflict, insert
from './statements/writes' import Write
struct User { @PrimaryKey id: Int, email: String, age: Int? }
const users = tableOf<User>().generated("id")
`;

/** The errors of the module `body` makes, each as its line's text and its message. */
const refused = (body: string) => errorsOf(header + body);

describe('a table', () => {
  it.each([
    {
      of: 'with no key',
      body: 'struct Bad { id: Int }\nconst bad = tableOf<Bad>()',
      says: 'no primary key (@PrimaryKey)',
    },
    {
      of: 'with a default of another type',
      body: 'struct Bad { @PrimaryKey id: Int, @DefaultValue{fn(): "x"} n: Int }\nconst bad = tableOf<Bad>()',
      says: "@DefaultValue of 'n'",
    },
    {
      of: 'counting a column that is not its key',
      body: 'struct Bad { @PrimaryKey id: Int, n: Int }\nconst bad = tableOf<Bad>().generated("n")',
      says: 'only as the whole primary key',
    },
    {
      of: 'referring to one its schema lacks',
      body: 'struct Bad { @PrimaryKey id: Int, @References{fn(): target<User, "id">()} userId: Int }\nconst bad = Schema.of([tableOf<Bad>()])',
      says: "a table that isn't there",
    },
  ])('$of is an error at its constant', ({ body, says }) => {
    expect(refused(body)).toEqual([
      { at: expect.stringContaining('const bad'), message: expect.stringContaining(says) },
    ]);
  });
});

describe('an insert', () => {
  const at = (row: string, conflict = '') =>
    refused(`fn write() -> Write<User>: insert(into: users, row: ${row}${conflict})`);

  it('compiles with every field but those the database fills', () => {
    expect(at('struct{email: "a", age: none}')).toEqual([]);
    expect(at('struct{email: "a", age: 3}', ', onConflict: Conflict.Replace(["email"])')).toEqual(
      [],
    );
  });

  it.each([
    { of: 'missing a field', row: 'struct{email: "a"}' },
    { of: 'giving a generated one', row: 'struct{id: 1, email: "a", age: none}' },
    { of: 'giving one of another type', row: 'struct{email: 3, age: none}' },
    { of: 'giving one the table lacks', row: 'struct{email: "a", age: none, nme: "b"}' },
  ])('$of does not', ({ row }) => {
    expect(at(row)).not.toEqual([]);
  });

  it('naming a field that is none on a conflict does not', () => {
    expect(
      at('struct{email: "a", age: none}', ', onConflict: Conflict.Replace(["nme"])'),
    ).not.toEqual([]);
  });
});
