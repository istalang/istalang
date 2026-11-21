---
description: when a match covers its subject's type; read before changing exhaustiveness checking
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [language, spec]
---

# 11.4 Exhaustiveness

**Exhaustiveness.** A `match` covers its subject's type when every value of it matches a case without a guard. A type is made of its constructors: an enum of its variants that hold a value, so `match r: case Ok(v): v` covers a `Result<Int, Never>`, whose `Err` holds none (§4.1), a union of its members, a literal type of its one value, so `Bool` of `true` and `false`, a tuple or a struct of its one shape, field by field, and an `Array` of its lengths, so `[]`, `[x]` and `[x, y, ...rest]` cover every array. An alternative covers what any of its alternatives covers. A range covers the literal members of a union it selects (`case 1..=3` covers `1 | 2 | 3`), and acts like a guard on an `Int`. `Int`, `Float`, `String` and the other types have no such list, so their literals never cover them; only a pattern taking anything does, or one naming the type. Neither has an `any` type: the types meeting its traits are never all known (§8.3), so a `match` on one needs `case _`. `==` against a literal or an enum variant counts as that pattern, so `next == none` covers a `T?`'s `None` member, while other comparisons, and `==` against a constant, act like guards (§11.1) and don't count. Nested patterns count by the same rules. A missing case is reported with examples of what isn't handled, a value of a type with no list being one no case names (`2` after `case 0` and `case 1` on an `Int`), and a case no value can reach, given the cases before it, is warned about. A difference's value is one of its left side's, so the values its right side takes out are never asked for, wherever it stands, in a tuple, a union, a field or an array's items too: `case (false, _)` and `case (true, false)` cover a `(Bool, Bool) - (true, true)`, and a case only those values would reach, `case (true, true)` there, is ruled out (§11.3). A case whose pattern is an error covers nothing, and what the cases leave isn't reported beside it, since that depends on what it meant. After a collapse (§4.2), the first case that matches wins, as among a pattern's alternatives; a case the collapse leaves unreachable isn't reported, since another instantiation may reach it.
