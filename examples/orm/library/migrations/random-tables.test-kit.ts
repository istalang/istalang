/**
 * Random tables, for the properties over migrations: a case is a list of numbers, which the program turns into tables and
 * what becomes of them as it goes, so nearly every case is one that can be, and a failing one shrinks as numbers do.
 */

import fc from 'fast-check';

/**
 * What a test's program makes tables by, written in it. It needs `Decimal`, `json`, `Json`, `Time`, `ColumnInfo`,
 * `ColumnType`, `IndexInfo`, `Reference`, `TableColumn` and `TableShape` imported.
 */
export const randomTables = `
const _tables = ["user", "order", "Odd 'name'", "a_b", "a \\"table\\" of the longest name there is: sixty-three bytes, all."]
const _columns = ["name", "group", "Two \\"words\\"", "b_c", "c", "é"]
const _types = [
  ColumnType.Integer, ColumnType.Text, ColumnType.Boolean, ColumnType.Real
  ColumnType.Decimal, ColumnType.Time, ColumnType.Json
]

# The numbers a case is made of, read one after another, 0 past the last.
struct Picks { numbers: Array<Int>, next: Int = 0 }
fn _pick(picks: &Picks, below: Int) -> Int:
  const number = picks.numbers.at(picks.next) ?? 0
  picks.next += 1
  number % below

# The value of the row \`row\` in a column of \`type\`, alike for a number and its text, so that widening one is known.
fn _value(type: ColumnType, row: Int) -> Json:
  match type:
    case Integer: row
    case Text: row.toString()
    case Boolean: row % 2 == 0
    case Real: row + 0.5
    case ColumnType.Decimal: json.encode(Decimal.from(row))
    case ColumnType.Time: json.encode(Time{value: row})
    case _: ["it's", row]

fn _id(generated: Bool) -> TableColumn:
  TableColumn{column: ColumnInfo{name: "id", type: ColumnType.Integer, optional: false}, generated}

fn _column(picks: &Picks, name: String, isNew: Bool) -> TableColumn:
  const type = _types[_pick(&picks, 7)]
  const optional = _pick(&picks, 2) == 0
  const defaulted = _pick(&picks, 3) == 0 or (isNew and not optional)
  if type == ColumnType.Time and not optional and _pick(&picks, 2) == 0:
    return TableColumn{column: ColumnInfo{name, type, optional}, generated: true}
  TableColumn{column: ColumnInfo{name, type, optional}, default: if defaulted: _value(type, 7) else: none}

fn _table(picks: &Picks, name: String, others: Array<String>, isFirst: Bool) -> TableShape:
  let columns = [_id(_pick(&picks, 2) == 0)]
  for column in _columns[0.._pick(&picks, 4)]:
    if _pick(&picks, 3) == 0:
      const to = others[_pick(&picks, others.length())]
      columns.push(TableColumn{column: ColumnInfo{name: column, type: ColumnType.Integer, optional: true}, references: Reference{table: to, column: "id"}})
    else: columns.push(_column(&picks, column, false))
  let indexes: Array<IndexInfo> = []
  if columns.length() > 1 and _pick(&picks, 2) == 0:
    indexes.push(IndexInfo{columns: [columns[1].column.name], unique: not isFirst and _pick(&picks, 2) == 0})
  if columns.length() > 2 and _pick(&picks, 2) == 0:
    indexes.push(IndexInfo{columns: [columns[2].column.name, "id"], unique: true})
  TableShape{name, columns, primaryKey: ["id"], indexes}
`;

// About seven numbers an operation.
const shortestCase = 20;
const longestCase = 140;

/** The numbers of one case. */
export const tableNumbers = fc.array(fc.nat({ max: 5039 }), {
  minLength: shortestCase,
  maxLength: longestCase,
  size: 'max',
});
