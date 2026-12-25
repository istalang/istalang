/** What doesn't compile of a query (design.md §3, §4), each error at what is wrong. */

import { describe, expect, it } from 'vitest';
import { errorsOf } from '../library.test-kit.ts';

const header = `
from '/std/json' import Json
from './expressions/expr' import expr
from './schema/annotations' import PrimaryKey
from './schema/table' import tableOf
from './statements/query' import asc, query
struct User { @PrimaryKey id: Int, name: String, age: Int?, state: "draft" | "live", any: Json }
struct Order { @PrimaryKey id: Int, code: String }
const users = tableOf<User>()
const orders = tableOf<Order>()
`;

const asked = (rest: string) => `${header}const asked = query(from: users, ${rest})`;
const where = (condition: string) => asked(`where: expr { ${condition} }`);

describe('a query', () => {
  it.each([
    'it.id == 3 and it.age == none and it.state == "draft" and it.any == none',
    'it.id in query(pick: ["id"], from: orders)',
    '18 < it.age < 65 or it.name.startsWith("a")',
  ])('compiles with %s', (condition) => {
    expect(errorsOf(where(condition))).toEqual([]);
  });

  it.each([
    { of: 'an unknown column', module: where('it.nme == "a"'), says: "no member 'nme'" },
    { of: 'one it picks', module: asked('pick: ["id", "nme"]'), says: 'nme' },
    { of: 'one it sorts by', module: asked('orderBy: expr { [asc(it.nme)] }'), says: 'nme' },
    { of: 'a value of another type', module: where('it.id == "3"'), says: 'Expr<Int> and String' },
    { of: 'one on the left', module: where('"3" == it.id'), says: 'String and Expr<Int>' },
    { of: 'one ordered', module: where('it.age < "3"'), says: 'Expr<Int?> and String' },
    { of: 'a text its column never holds', module: where('it.state == "lost"'), says: 'String' },
    { of: 'columns of two types', module: where('it.id == it.name'), says: 'Expr<String>' },
    { of: 'values of another type', module: where('it.id in ["a"]'), says: 'Expr<Int>' },
    {
      of: 'a query of another type',
      module: where('it.id in query(pick: ["code"], from: orders)'),
      says: 'Expr<Int>',
    },
    { of: 'none for a column never null', module: where('it.id == none'), says: 'None' },
    { of: 'none first for a column never null', module: where('none == it.id'), says: 'None' },
    { of: 'none as unequal to a column never null', module: where('it.id != none'), says: 'None' },
    { of: 'none ordered', module: where('it.age < none'), says: 'None' },
    { of: 'a column that is no condition', module: where('it.id'), says: 'Expr<Int>' },
    { of: 'a condition of a number', module: where('it.id and it.age > 3'), says: 'Expr<Int>' },
    {
      of: "a condition as an if's",
      module: where('if it.id == 3: it.age == 4 else: it.age == 5'),
      says: 'Bool',
    },
  ])('does not with $of', ({ module, says }) => {
    expect(errorsOf(module)).toEqual([
      { at: expect.stringContaining('const asked'), message: expect.stringContaining(says) },
    ]);
  });

  it.each(['u.id == 3', 'u.name.startsWith("a")', 'u.id in [1]', 'not (u.id == 3)'])(
    'does not with %s left on a line of its own',
    (lost) => {
      const module = `${header}const asked = query(
  from: users
  where: expr fn u: {
    ${lost}
    u.age > 4
  }
)`;
      expect(errorsOf(module)).toEqual([
        {
          at: expect.stringContaining(lost),
          message: expect.stringContaining('This condition or value is lost'),
        },
      ]);
    },
  );
});
