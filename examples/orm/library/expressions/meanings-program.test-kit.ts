/**
 * The program that holds a database to Ista (meanings.test-kit.ts): `found` reads a condition and an order as data, makes
 * a query of them and computes the same itself, so nothing here knows SQL.
 */

import { created, programOf } from '../library.test-kit.ts';

/** What a condition and an order given as data keep of the rows given with them: asked of the database, and computed by Ista. */
export const program = programOf(`
from '/std/decimal' import Decimal
from '/std/json' import * as json, Decodable, Encodable, Json
from '/std/time' import Time
from './expressions/expr' import conditionOf, expr, Expr, Ordered
from './schema/annotations' import PrimaryKey
from './schema/table' import Schema, tableOf
from './sql/creation' import createTables
from './running/externs' import execute
from './statements/insert' import insert
from './statements/query' import asc, desc, Order, query
from './statements/sources' import fieldOf, Row
from './running/database' import db
from './sql/errors' import DbError
from './running/transactions' import Tx

struct Item:
  @PrimaryKey
  id: Int
  flag: Bool
  maybeFlag: Bool?
  count: Int
  maybeCount: Int?
  ratio: Float
  maybeRatio: Float?
  price: Decimal
  maybePrice: Decimal?
  name: String
  maybeName: String?
  at: Time
  maybeAt: Time?
  note: Array<Int>?

const items = tableOf<Item>()
${created}
live async fn create() -> Result<Unit, DbError>:
  const tx = (await _created(Schema.of([items])))?
  await tx.commit()

# A condition as data, its columns named by their fields.
enum Condition:
  Flag
  MaybeFlag(value: Bool?)
  Flags
  Unnoted
  Constant(value: Bool)
  Compares(kind: String, left: String, operator: String, right: String)
  Meets(kind: String, field: String, operator: String, value: Json, isFirst: Bool)
  Among(kind: String, field: String, values: Array<Json>)
  AmongRows(kind: String, field: String, rows: String)
  Begins(text: String)
  Holds(text: String)
  # one column's text sought in another's
  Within(field: String, isStart: Bool)
  FlagAmong(field: String, values: Array<Bool?>)
  # arithmetic, and texts joined, then compared
  Scaled(factor: Float, bound: Float)
  Suffixed(suffix: String, text: String)
  Is(condition: Condition, value: Bool)
  Not(condition: Condition)
  And(left: Condition, right: Condition)
  Or(left: Condition, right: Condition)

struct By { kind: String, field: String, isDescending: Bool }

fn _decoded<T: Decodable>(value: Json) -> T:
  match json.decode<T>(value):
    case Ok(decoded): decoded
    case Err(error): panic(error.message)

# --- asked of the database

fn _asked(row: Row<Item>, condition: Condition) -> Expr<Bool> | Bool:
  match condition:
    case Flag: row.flag
    case MaybeFlag(value): row.maybeFlag == value
    case Flags: row.flag == row.maybeFlag
    case Unnoted: row.note == none
    case Constant(value): value
    case Begins(text): row.maybeName.startsWith(text)
    case Holds(text): row.name.contains(text)
    case Within(field, isStart):
      const part = fieldOf<Item, String?>(row, field)
      if isStart: row.name.startsWith(part) else: row.name.contains(part)
    case FlagAmong(field, values): fieldOf<Item, Bool?>(row, field) in values
    case Scaled(factor, bound): factor * row.ratio - row.ratio <= bound
    case Suffixed(suffix, text): row.name + suffix == text
    case Is(inner, value): conditionOf(_asked(row, inner)) == value
    case Not(inner): not _asked(row, inner)
    case And(left, right): _asked(row, left) and _asked(row, right)
    case Or(left, right): _asked(row, left) or _asked(row, right)
    case Compares(kind, ...) | Meets(kind, ...) | Among(kind, ...) | AmongRows(kind, ...):
      match kind:
        case "count": _askedOf<Int>(row, condition)
        case "ratio": _askedOf<Float>(row, condition)
        case "price": _askedOf<Decimal>(row, condition)
        case "name": _askedOf<String>(row, condition)
        case _: _askedOf<Time>(row, condition)

fn _askedOf<T in Ordered and Encodable & Decodable>(row: Row<Item>, condition: Condition) -> Expr<Bool>:
  match condition:
    case Compares(_, left, operator, right):
      _compared<T>(fieldOf(row, left), operator, fieldOf(row, right))
    case Meets(_, field, operator, value, isFirst):
      const column = fieldOf<Item, T?>(row, field)
      if value == none:
        if operator == "==": return column == none
        return column != none
      const given = _decoded<T>(value)
      if isFirst: _givenFirst(given, operator, column)
      else: _givenLast(column, operator, given)
    case Among(_, field, values):
      fieldOf<Item, T?>(row, field) in values.map(_decoded<T?>)
    case AmongRows(_, field, rows):
      const all = query(columns: expr fn each: struct{held: fieldOf<Item, T?>(each, rows)}, from: items)
      fieldOf<Item, T?>(row, field) in all
    case _: panic("No condition of a kind.")

fn _compared<T in Ordered>(left: Expr<T?>, operator: String, right: Expr<T?>) -> Expr<Bool>:
  match operator:
    case "==": left == right
    case "!=": left != right
    case "<": left < right
    case "<=": left <= right
    case ">": left > right
    case _: left >= right

fn _givenLast<T in Ordered and Encodable>(left: Expr<T?>, operator: String, right: T) -> Expr<Bool>:
  match operator:
    case "==": left == right
    case "!=": left != right
    case "<": left < right
    case "<=": left <= right
    case ">": left > right
    case _: left >= right

fn _givenFirst<T in Ordered and Encodable>(left: T, operator: String, right: Expr<T?>) -> Expr<Bool>:
  match operator:
    case "==": left == right
    case "!=": left != right
    case "<": left < right
    case "<=": left <= right
    case ">": left > right
    case _: left >= right

fn _askedOrder(row: Row<Item>, by: By) -> Order:
  const column = fieldOf<Item, Json>(row, by.field)
  if by.isDescending: desc(column) else: asc(column)

# --- computed by Ista

type Stored = Omit<Item, Never>

fn _kept(item: Stored, all: Array<Stored>, condition: Condition) -> Bool:
  match condition:
    case Flag: item.flag
    case MaybeFlag(value): item.maybeFlag == value
    case Flags: item.flag == item.maybeFlag
    case Unnoted: item.note == none
    case Constant(value): value
    case Begins(text): item.maybeName?.startsWith(text) ?? false
    case Holds(text): text in item.name
    case Within(field, isStart):
      const part = _held<String>(item, field)
      if part == none: false
      elif isStart: item.name.startsWith(part)
      else: part in item.name
    case FlagAmong(field, values): _held<Bool>(item, field) in values
    case Scaled(factor, bound): factor * item.ratio - item.ratio <= bound
    case Suffixed(suffix, text): item.name + suffix == text
    case Is(inner, value): _kept(item, all, inner) == value
    case Not(inner): not _kept(item, all, inner)
    case And(left, right): _kept(item, all, left) and _kept(item, all, right)
    case Or(left, right): _kept(item, all, left) or _kept(item, all, right)
    case Compares(kind, ...) | Meets(kind, ...) | Among(kind, ...) | AmongRows(kind, ...):
      match kind:
        case "count": _keptOf<Int>(item, all, condition)
        case "ratio": _keptOf<Float>(item, all, condition)
        case "price": _keptOf<Decimal>(item, all, condition)
        case "name": _keptOf<String>(item, all, condition)
        case _: _keptOf<Time>(item, all, condition)

fn _held<T: Decodable>(item: Stored, field: String) -> T?:
  for K in keyof(Item):
    if K == field: return _decoded<T?>(json.encode(item[K]))
  panic("No such field.")

fn _keptOf<T: Comparable & Decodable>(item: Stored, all: Array<Stored>, condition: Condition) -> Bool:
  match condition:
    case Compares(_, left, operator, right):
      _holds(_held<T>(item, left), operator, _held<T>(item, right))
    case Meets(_, field, operator, value, isFirst):
      const given = _decoded<T?>(value)
      if isFirst: _holds(given, operator, _held<T>(item, field))
      else: _holds(_held<T>(item, field), operator, given)
    case Among(_, field, values): _held<T>(item, field) in values.map(_decoded<T?>)
    case AmongRows(_, field, rows):
      _held<T>(item, field) in all.map(fn each: _held<T>(each, rows))
    case _: panic("No condition of a kind.")

# An ordering holds of no none.
fn _holds<T: Comparable>(left: T?, operator: String, right: T?) -> Bool:
  match operator:
    case "==": left == right
    case "!=": left != right
    case _:
      if left == none or right == none: return false
      match operator:
        case "<": left < right
        case "<=": left <= right
        case ">": left > right
        case _: left >= right

fn _placed(left: Stored, right: Stored, by: Array<By>) -> Int:
  for each in by:
    const place = match each.kind:
      case "count": _placedOf<Int>(left, right, each.field)
      case "ratio": _placedOf<Float>(left, right, each.field)
      case "price": _placedOf<Decimal>(left, right, each.field)
      case "name": _placedOf<String>(left, right, each.field)
      case _: _placedOf<Time>(left, right, each.field)
    if place != 0: return if each.isDescending: -place else: place
  left.id - right.id

fn _placedOf<T: Comparable & Decodable>(left: Stored, right: Stored, field: String) -> Int:
  const (one, other) = (_held<T>(left, field), _held<T>(right, field))
  if one == none and other == none: 0
  elif one == none: -1
  elif other == none: 1
  else: op_compare(one, other)

# --- both, in a transaction let go of, so its rows are gone after

struct Asked { condition: Condition, by: Array<By> }
struct Found { asked: Array<Int>, computed: Array<Int>, count: Int, first: Int?, read: Array<Bool>, held: Array<Bool> }

live async fn found(rows: Array<Stored>, asked: Array<Asked>) -> Result<Array<Found>, DbError>:
  const tx = (await Tx.open(db))?
  _ = (await tx.run(insert(into: items, rows: rows)))?
  let answers: Array<Found> = []
  for each in asked: answers.push((await _found(tx, rows, each))?)
  Ok(answers)

live async fn _found(tx: Tx, rows: Array<Stored>, esc asked: Asked) -> Result<Found, DbError>:
  const Asked{condition, by} = asked
  const kept = query(
    pick: ["id"]
    from: items
    where: expr { _asked(it, condition) }
    orderBy: expr fn row: [...by.map(fn each: _askedOrder(row, each)), asc(row.id)]
  )
  const given = (await tx.all(kept))?
  const count = (await tx.count(kept))?
  const first = (await tx.first(kept))?
  # The same condition chosen as a column, read of every row rather than filtering them.
  const chosen = (await tx.all(query(
    columns: expr fn row: struct{holds: conditionOf(_asked(row, condition))}
    from: items
    orderBy: expr fn row: [asc(row.id)]
  )))?
  let computed = rows.filter { _kept(it, rows, condition) }
  computed.sort(fn(left, right): _placed(left, right, by))
  Ok(Found{
    asked: given.map { it.id }
    computed: computed.map { it.id }
    count
    first: first?.id
    read: chosen.map { it.holds }
    held: rows.map { _kept(it, rows, condition) }
  })
`);
