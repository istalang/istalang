/** What doesn't compile of a join, a group, nested rows, an update and a delete (design.md §3), each error at what is wrong. */

import { describe, expect, it } from 'vitest';
import { errorsOf } from '../library.test-kit.ts';

const header = `
from './expressions/aggregates' import average, count, greatest, sum
from './expressions/expr' import expr
from './schema/annotations' import PrimaryKey
from './schema/table' import generated, tableOf
from './statements/join' import join, leftJoin
from './statements/nested' import one
from './statements/query' import query
from './statements/update' import delete, update
struct User { @PrimaryKey id: Int, name: String, age: Int?, teamId: Int }
struct Team { @PrimaryKey id: Int, name: String, size: Int }
const users = tableOf<User>().generated("id")
const teams = tableOf<Team>()
`;

const grouped = (columns: string) =>
  `const made = query(from: users, groupBy: expr { struct{team: it.teamId} }, columns: expr fn(by, u): struct{${columns}})`;
const joined = (columns: string, on = 'u.teamId == t.id') =>
  `const made = join(users, teams, on: expr fn(u, t): ${on}, columns: expr fn(u, t): struct{${columns}})`;
const leftJoined = (columns: string) =>
  `const made = leftJoin(users, teams, on: expr fn(u, t): u.teamId == t.id, columns: expr fn(u, t): struct{${columns}})`;
const updated = (set: string) =>
  `const made = update(users, set: expr { ${set} }, where: expr { it.id == 3 })`;

describe('a statement', () => {
  it.each([
    grouped('team: by.team, people: count(), oldest: greatest(u.age), mean: average(u.age)'),
    joined('who: u.name, team: t.name, large: t.size > 3'),
    leftJoined('size: t.size, alone: t.name == none'),
    updated('it.age = 3; it.age = none; it.age = it.teamId; it.teamId += 1'),
    'const made = delete(from: users, where: expr { true })',
  ])('compiles: %s', (made) => {
    expect(errorsOf(`${header}${made}`)).toEqual([]);
  });

  it.each([
    { of: 'a column neither grouped nor aggregated', made: grouped('age: u.age'), says: 'Each' },
    { of: 'one it groups by none of', made: grouped('age: by.age'), says: "'age'" },
    { of: 'a sum of texts', made: grouped('all: sum(u.name)'), says: 'String' },
    { of: 'a row in a condition', made: joined('id: u.id', 'u.name == t.size'), says: 'Expr<Int>' },
    { of: 'a column a side lacks', made: joined('size: u.size'), says: "'size'" },
    { of: 'a generated column written', made: updated('it.id = 4'), says: 'id' },
    { of: 'a column written the table lacks', made: updated('it.nme = "a"'), says: 'nme' },
    { of: 'a value of another type', made: updated('it.teamId = "a"'), says: 'String' },
    { of: 'none for a column never null', made: updated('it.teamId = none'), says: 'None' },
    { of: 'a column that may be none', made: updated('it.teamId = it.age'), says: 'Int?' },
  ])('does not with $of', ({ made, says }) => {
    expect(errorsOf(`${header}${made}`)).toEqual([
      { at: expect.stringContaining('const made'), message: expect.stringContaining(says) },
    ]);
  });

  it.each([
    'const made = update(users, set: expr { it.age = 3 })',
    'const made = delete(from: users)',
  ])('does not with no `where`: %s', (made) => {
    expect(errorsOf(`${header}${made}`)).not.toEqual([]);
    expect(errorsOf(`${header}${made.slice(0, -1)}, where: expr { it.id == 3 })`)).toEqual([]);
  });

  it('gives none for what a left join may not match', () => {
    const module = `${header}
fn sizes() -> Array<{ size: Int }>:
  const source = leftJoin(users, teams, on: expr fn(u, t): u.teamId == t.id, columns: expr fn(u, t): struct{size: t.size})
  _rowsOf(source)
from './statements/sources' import Origin
fn _rowsOf<R: {}>(source: Origin<R>) -> Array<R>: []
`;
    expect(errorsOf(module)).toEqual([
      {
        at: expect.stringContaining('_rowsOf(source)'),
        message: expect.stringContaining('Expr<Int?>'),
      },
    ]);
  });
});
