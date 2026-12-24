---
description: what today's language does and refuses for the ORM, probed on main at da6c657b8, with the prototypes' full sources; read before building P1 or P2 of the orm task
status: active
last_updated: 2026-12-24
tags: [research, orm]
---

# Language probes for the ORM

Run with `ista check` / `ista test` from source on `da6c657b8`. "Checks" means no errors; SQL text was
read where a test printed it. Only the first prototype (a chained builder, since dropped) ran on a
database: SQLite, through `ista run --host`, with a transaction, a delegated query and `--const`
exporting a table.

## Works
- Tables as constants from annotated structs; `annotation` read per field; a panic in `tableOf` is an
  error at the constant. `@References{fn(): target<Team, "id">()}` is read in a constant's call.
- `.generated("id")` giving `Table<R, "id">`, and `Omit<R, G>` for an insert's row.
- Column types by a type `match`, read as values by `for K in keyof({ [F in KindOf<T>]: Unit })`:
  `Int?` gives `integer` and `null`, a literal union `text`, structs and enums `json`.
- Joins naming their columns, three tables, a grouped subquery joined, grouping with `Each<T>`.
- `insert`, `update` with `to` and `.now`, `delete` as a function's name.
- `once<R>`: a sendable live block delegated with a key drawn from `random` (checked, not run).
- 60 tables of 16 columns with a query each: 4.2 s to check, against 1.1 s for a one-line module.

## Rechecked on main at 0e09d76b74
Closed since: `pick: ["id"]` for `Array<K>`, by position and by name, in a constant; keys of `keyof(Pick<R, K>)` and
`keyof(Omit<R, K>)` given for `K in keyof(R)`; `make().typed<Int>()`, and after a template. Contexts in constants are no
longer needed (design.md § 4, Aliases). Still refused: `K` inferred from a partial struct for `Pick<R, K>`. `["id", "emial"]` is an error
over the whole call, not at `"emial"`.

## Refused, on da6c657b8
- `select` is a reserved word, as a parameter's or an argument's name too.
- `pick: ["id"]` for `Array<K>`, `K: keyof(R)`: 5134, "String doesn't meet keyof(User)"; a rest
  parameter works. (P1)
- `const q = f()` where `f` reads a context, even an optional or an empty one: 5026. (P1)
- `F` of `for F in keyof(Pick<R, K>)` given for `K in keyof(R)`: 5131; `isOneMember`
  (`checker/types/fitting/member-arguments.ts`) asks each member of `F`'s union to be a member, and a
  key set `K` is none. `r[F]` works. (P1)
- `make().typed<Int>()`, and after `]` or a template: read as a comparison; `s.typed<Int>()` works. (P1)
- `u.age > 3` as an `Expr`: `op_compare` gives an `Int`, and `==` can't be overloaded.
- A partial struct for an update's `set`: `K` can't be inferred from `Pick<R, K>` (5100).
- A static function witness whose own type parameter only its owner names
  (`fn Optional.kind<T: Stored>() -> String`): 5100. Naming it in the result works.
- A witness for an alias of a literal union (`fn Status.column()`): 5145, 5134. Hence the type `match`.
- Overloads told apart only by a lambda's parameters: 5003. Hence `pick` and `columns` as two names.
- Callbacks not `inert` beside an `any(Source<R>)`: 5725. Hence `inert fn` and `any(Source<R> & Inert)`.
- `mut self` pushing on an array a constant holds: 5230. Hence updated copies.

## Prototype: sources, joins, grouping
```ista
from '/std/json' import Decodable, Encodable
struct Expr<T> { sql: String, type Data = T }
struct Each<T> { sql: String }
# A source's columns: each field's SQL
struct Cols<R: {}> { of: Map<String, String> }
struct MaybeCols<R: {}> { of: Map<String, String> }
struct EachCols<R: {}> { of: Map<String, String> }
fn op_index<R: {}, K in keyof(R)>(self: Cols<R>, key: K) -> Expr<R[K]>: Expr{sql: self.of[key]}
fn op_index<R: {}, K in keyof(R)>(self: MaybeCols<R>, key: K) -> Expr<R[K]?>: Expr{sql: self.of[key]}
fn op_index<R: {}, K in keyof(R)>(self: EachCols<R>, key: K) -> Each<R[K]>: Each{sql: self.of[key]}
struct Table<R: {}> { name: String }
struct Query<R: {}> { sql: String, fields: Array<String> }
struct Joined<R: {}> { sql: String, of: Map<String, String> }
struct Origin<R: {}> { sql: String, of: Map<String, String> }
trait Source<R: {}> { fn source(self: Self) -> Origin<R> }
fn source<R: {}>(self: Table<R>) -> Origin<R>:
  let of: Map<String, String> = [:]
  for K in keyof(R): of[K] = `${self.name}.${K}`
  Origin{sql: self.name, of}
fn source<R: {}>(self: Query<R>) -> Origin<R>:
  let of: Map<String, String> = [:]
  for f in self.fields: of[f] = `q.${f}`
  Origin{sql: `(${self.sql}) as q`, of}
fn source<R: {}>(self: Joined<R>) -> Origin<R>: Origin{sql: self.sql, of: self.of}
trait Selected:
  type Data: Decodable
  fn part(self: Self) -> String
fn part<T: Decodable>(self: Expr<T>) -> String: self.sql
type Shape<P: { [_]: Selected }> = { [F in keyof(P)]: P[F].Data }
fn _parts<P: { [_]: Selected }>(p: P) -> Map<String, String>:
  let of: Map<String, String> = [:]
  for k, v in ...p: of[k] = v.part()
  of
fn join<A: {}, B: {}, P: { [_]: Selected }>(left: any(Source<A> & Inert), right: any(Source<B> & Inert), on: inert fn(Cols<A>, Cols<B>) -> Expr<Bool>, columns: inert fn(Cols<A>, Cols<B>) -> P) -> Joined<Shape<P>>:
  const l = left.source()
  const r = right.source()
  Joined{sql: `${l.sql} join ${r.sql} on ${on(Cols{of: l.of}, Cols{of: r.of}).sql}`, of: _parts(columns(Cols{of: l.of}, Cols{of: r.of}))}
fn leftJoin<A: {}, B: {}, P: { [_]: Selected }>(left: any(Source<A> & Inert), right: any(Source<B> & Inert), on: inert fn(Cols<A>, Cols<B>) -> Expr<Bool>, columns: inert fn(Cols<A>, MaybeCols<B>) -> P) -> Joined<Shape<P>>:
  const l = left.source()
  const r = right.source()
  Joined{sql: `${l.sql} left join ${r.sql} on ${on(Cols{of: l.of}, Cols{of: r.of}).sql}`, of: _parts(columns(Cols{of: l.of}, MaybeCols{of: r.of}))}
fn eq<T: Encodable>(self: Expr<T>, value: T) -> Expr<Bool>: Expr{sql: `${self.sql} = ?`}
fn eq<T>(self: Expr<T>, other: Expr<T?>) -> Expr<Bool>: Expr{sql: `${self.sql} = ${other.sql}`}
fn gt<T: Encodable>(self: Expr<T>, value: T) -> Expr<Bool>: Expr{sql: `${self.sql} > ?`}
fn count() -> Expr<Int>: Expr{sql: "count(*)"}
fn greatest<T>(e: Each<T>) -> Expr<T?>: Expr{sql: `max(${e.sql})`}
fn _all<R: {}>(s: Cols<R>) -> Expr<Bool>: Expr{sql: "true"}
fn _select(of: Map<String, String>, f: String, cond: String, tail: String) -> String:
  `select ${[for (k, v) in of: `${v} as ${k}`].join(", ")} from ${f} where ${cond}${tail}`
fn query<R: {}>(from: any(Source<R> & Inert), where: inert fn(Cols<R>) -> Expr<Bool> = _all<R>) -> Query<R>:
  const f = from.source()
  Query{sql: _select(f.of, f.sql, where(Cols{of: f.of}).sql, ""), fields: f.of.keys()}
fn query<R: {}, P: { [_]: Selected }>(columns: inert fn(Cols<R>) -> P, from: any(Source<R> & Inert), where: inert fn(Cols<R>) -> Expr<Bool> = _all<R>) -> Query<Shape<P>>:
  const f = from.source()
  const of = _parts(columns(Cols{of: f.of}))
  Query{sql: _select(of, f.sql, where(Cols{of: f.of}).sql, ""), fields: of.keys()}
fn query<R: {}, G: {}, P: { [_]: Selected }>(columns: inert fn(G, EachCols<R>) -> P, from: any(Source<R> & Inert), groupBy: inert fn(Cols<R>) -> G, where: inert fn(Cols<R>) -> Expr<Bool> = _all<R>) -> Query<Shape<P>>:
  const f = from.source()
  const of = _parts(columns(groupBy(Cols{of: f.of}), EachCols{of: f.of}))
  Query{sql: _select(of, f.sql, where(Cols{of: f.of}).sql, " group by .."), fields: of.keys()}
struct User { id: Int, name: String, age: Int?, teamId: Int }
struct Account { id: Int, plan: String }
struct Team { id: Int, title: String }
const users = Table<User>{name: "users"}
const accounts = Table<Account>{name: "accounts"}
const teams = Table<Team>{name: "teams"}
```

Its uses:

```ista
from '/std/testing' import assertEq, Suite, Test, test
from './n' import *
fn members() -> Joined<{ name: String, age: Int?, plan: String }>:
  join(
    users
    accounts
    on: fn(u, a): eq(u.id, a.id)
    columns: fn(u, a): struct{name: u.name, age: u.age, plan: a.plan}
  )
fn two() -> Query<{ name: String, age: Int?, plan: String }>:
  query(from: members(), where: fn m: gt(m.age, 30))
fn left() -> Query<{ name: String, plan: String? }>:
  query(from: leftJoin(
    users
    accounts
    on: fn(u, a): eq(u.id, a.id)
    columns: fn(u, a): struct{name: u.name, plan: a.plan}
  ))
fn three() -> Query<{ name: String, plan: String, team: String }>:
  query(
    from: join(
      join(users, accounts, on: fn(u, a): eq(u.id, a.id), columns: fn(u, a): struct{name: u.name, teamId: u.teamId, plan: a.plan})
      teams
      on: fn(m, t): eq(m.teamId, t.id)
      columns: fn(m, t): struct{name: m.name, plan: m.plan, team: t.title}
    )
    where: fn r: eq(r.team, "red")
  )
fn grouped() -> Query<{ plan: String, people: Int, oldest: Int? }>:
  query(
    columns: fn(by, m): struct{plan: by.plan, people: count(), oldest: greatest(m.age)}
    from: members()
    groupBy: fn m: struct{plan: m.plan}
  )
fn sub() -> Query<{ name: String, people: Int }>:
  query(from: join(
    teams
    query(columns: fn(by, u): struct{team: by.team, people: count()}, from: users, groupBy: fn u: struct{team: u.teamId})
    on: fn(t, n): eq(t.id, n.team)
    columns: fn(t, n): struct{name: t.title, people: n.people}
  ))
@Suite{"n"}
fn s() -> Array<Test>: [test("sql", go)]
fn go(): assertEq([two().sql, left().sql, three().sql, grouped().sql, sub().sql], [])
```

## Prototype: writes
```ista
from '/std/json' import * as json, Decodable, Encodable, Json
struct Expr<T> { sql: String }
struct Target<T> { name: String }
struct Cols<R: {}> { a: String }
struct TargetCols<R: {}> { a: String }
fn op_index<R: {}, K in keyof(R)>(self: Cols<R>, key: K) -> Expr<R[K]>: Expr{sql: key}
fn op_index<R: {}, K in keyof(R)>(self: TargetCols<R>, key: K) -> Target<R[K]>: Target{name: key}
fn get now<T>(self: Target<T>) -> Expr<T>: Expr{sql: self.name}
fn plus(self: Expr<Int>, n: Int) -> Expr<Int>: Expr{sql: `${self.sql} + ${n}`}
struct Assignment { sql: String }
fn to<T: Encodable>(self: Target<T>, value: T) -> Assignment: Assignment{sql: `${self.name} = ?`}
fn to<T>(self: Target<T>, value: Expr<T>) -> Assignment: Assignment{sql: `${self.name} = ${value.sql}`}
fn eq<T: Encodable>(self: Expr<T>, value: T) -> Expr<Bool>: Expr{sql: `${self.sql} = ?`}
struct Table<R: {}, G: keyof(R) = Never> { name: String, gen: Array<G> }
struct Write<R> { sql: String }
enum Conflict { Fail, Skip }
fn insert<R: { [_]: Encodable }, G: keyof(R)>(into: Table<R, G>, row: Omit<R, G>, onConflict: Conflict = Conflict.Fail) -> Write<R>: Write{sql: ""}
fn insert<R: { [_]: Encodable }, G: keyof(R)>(into: Table<R, G>, rows: Array<Omit<R, G>>, onConflict: Conflict = Conflict.Fail) -> Write<R>: Write{sql: ""}
fn update<R: {}, G: keyof(R)>(table: Table<R, G>, set: inert fn(TargetCols<R>) -> Array<Assignment>, where: inert fn(Cols<R>) -> Expr<Bool>) -> Write<R>: Write{sql: ""}
fn delete<R: {}, G: keyof(R)>(from: Table<R, G>, where: inert fn(Cols<R>) -> Expr<Bool>) -> Write<R>: Write{sql: ""}
struct User { id: Int, name: String, visits: Int }
const users = Table<User, "id">{name: "users", gen: ["id"]}
fn a() -> Write<User>: insert(into: users, row: struct{name: "a", visits: 0})
fn b() -> Write<User>: insert(into: users, rows: [struct{name: "a", visits: 0}, struct{name: "b", visits: 0}], onConflict: Conflict.Skip)
fn c() -> Write<User>:
  update(
    users
    set: fn u: [to(u.name, "x"), to(u.visits, u.visits.now.plus(1))]
    where: fn u: eq(u.id, 3)
  )
fn d() -> Write<User>: delete(from: users, where: fn u: eq(u.id, 3))
```

## Prototype: aliases by depth
```ista
from '/std/json' import Encodable
enum Part { Text(text: String), Alias(depth: Int, index: Int) }
struct Sql { parts: Array<Part> }
struct Expr<T> { sql: Sql }
struct Cols<R: {}> { depth: Int, index: Int }
fn op_index<R: {}, K in keyof(R)>(self: Cols<R>, key: K) -> Expr<R[K]>:
  Expr{sql: Sql{parts: [Part.Alias(self.depth, self.index), Part.Text(`.${key}`)]}}
fn text(self: Sql) -> String:
  self.parts.map(fn p: _text(p)).join("")
fn _text(p: Part) -> String:
  match p:
    case Text(text): text
    case Alias(depth, index): `t${depth}_${index}`
struct Table<R: {}> { name: String }
struct Query<R: {}> { sql: Sql, base: Int }
struct Joined<R: {}> { sql: Sql, base: Int, count: Int }
fn _t(text: String) -> Sql: Sql{parts: [Part.Text(text)]}
fn op_add(left: Sql, right: Sql) -> Sql: Sql{parts: [...left.parts, ...right.parts]}
fn eq<T>(self: Expr<T>, other: Expr<T?>) -> Expr<Bool>: Expr{sql: self.sql + _t(" = ") + other.sql}
fn eq<T: Encodable>(self: Expr<T>, value: T) -> Expr<Bool>: Expr{sql: self.sql + _t(" = ?")}
fn _all<R: {}>(c: Cols<R>) -> Expr<Bool>: Expr{sql: _t("true")}
fn _here() using{ depth: Int? } -> Int: (depth ?? -1) + 1
fn query<R: {}>(from: Table<R>, where: inert fn(Cols<R>) using{ depth: Int } -> Expr<Bool> = _all<R>) -> Query<R>:
  const d = _here()
  const cond = Using{depth: d} { where(Cols{depth: d, index: 0}) }
  Query{base: d, sql: _t(`select * from ${from.name} t${d}_0 where `) + cond.sql}
fn exists<R: {}>(q: Query<R>) -> Expr<Bool>: Expr{sql: _t("exists(") + q.sql + _t(")")}
struct User { id: Int, bossId: Int? }
const users = Table<User>{name: "users"}
fn top() -> Query<User>: query(from: users, where: fn u: exists(query(from: users, where: fn b: eq(b.id, u.bossId))))
fn reports(u: Cols<User>) -> Query<User>: query(from: users, where: fn r: eq(r.id, u.bossId) )
fn deep() -> Query<User>: query(from: users, where: fn u: exists(query(from: users, where: fn b: exists(reports(u)))))
```

## Probe: column types
```ista
from '/std/decimal' import Decimal

from '/std/json' import Encodable, Decodable
from '/std/time' import Time
type KindOf<T> = match T:
  case None: "null"
  case Bool: "boolean"
  case Int: "integer"
  case Float: "real"
  case Decimal: "decimal"
  case String: "text"
  case Time: "time"
  case _: "json"
type Status = "draft" | "live"
enum Color { Red, Mixed(of: Int) }
struct Address { city: String }
struct Post { id: Int, at: Time, price: Decimal, status: Status, color: Color?, home: Address, tags: Array<String>, flag: Bool }
fn kinds<T>() -> Array<String>: [for K in keyof({ [F in KindOf<T>]: Unit }): K as String]
fn all<R: { [_]: Encodable & Decodable }>() -> Array<(String, Array<String>)>: [for K in keyof(R): (K as String, kinds<R[K]>())]
const post = all<Post>()
```

## Probe: a write once
```ista
from '/std/json' import * as json, Decodable, Encodable
from '/std/random' import * as random
from '/std/runtime' import * as runtime
extern live struct Tx
extern live async fn begin(url: String) -> Result<Tx>
extern live fn dispose(self: Tx)
extern live async fn commit(tx: Tx) -> Result<Unit>
extern live async fn done(tx: Tx, key: String) -> Result<String?>
extern live async fn remember(tx: Tx, key: String, value: String) -> Result<Unit>
live async fn once<R: Encodable & Decodable>(url: String, key: String, work: sendable live async fn(Tx) -> Result<R>) -> Result<R>:
  const tx = (await begin(url))?
  match (await done(tx, key))?:
    case None:
      const value = (await work(tx))?
      (await remember(tx, key, json.stringify(value)))?
      (await commit(tx))?
      Ok(value)
    case known: json.parse<R>(known)
ista async fn write<R: Encodable & Decodable>(url: String, esc work: sendable live async fn(Tx) -> Result<R>) -> Result<R>:
  const key = random.uuid()
  await runtime.delegate once(url, key, work)
extern live async fn insert(tx: Tx, name: String) -> Result<Int>
ista async fn go(name: String) -> Result<Int>:
  await write("db") { const id = (await insert(it, name))?; await insert(it, `${name} ${id}`) }
```

## Prototype: conditions
```ista
from '/std/json' import * as json, Encodable
struct Expr<T> { sql: String }
struct Cols<R: {}> { alias: String }
fn op_index<R: {}, K in keyof(R)>(self: Cols<R>, key: K) -> Expr<R[K]>: Expr{sql: key}
fn _binary<T: Encodable>(left: String, op: String, value: T) -> Expr<Bool>: Expr{sql: `${left} ${op} ${json.stringify(value)}`}
fn eq<T: Encodable>(self: Expr<T>, right: T) -> Expr<Bool>:
  if json.stringify(right) == "null": Expr{sql: `${self.sql} is null`} else: _binary(self.sql, "=", right)
fn eq<T>(self: Expr<T>, other: Expr<T?>) -> Expr<Bool>: Expr{sql: `${self.sql} = ${other.sql}`}
fn gt<T: Encodable>(self: Expr<T>, right: T) -> Expr<Bool>: _binary(self.sql, ">", right)
fn oneOf<T: Encodable>(self: Expr<T>, right: Array<T>) -> Expr<Bool>: _binary(self.sql, "in", right)
fn op_bitOr(left: Expr<Bool>, right: Expr<Bool>) -> Expr<Bool>: Expr{sql: `(${left.sql} or ${right.sql})`}
fn op_bitAnd(left: Expr<Bool>, right: Expr<Bool>) -> Expr<Bool>: Expr{sql: `(${left.sql} and ${right.sql})`}
fn op_bitNot(value: Expr<Bool>) -> Expr<Bool>: Expr{sql: `not ${value.sql}`}
struct User { id: Int, name: String, age: Int?, active: Bool, bossId: Int? }
fn where(f: fn(Cols<User>) -> Expr<Bool>) -> String: f(Cols{alias: "u"}).sql
```
