---
description: target state of blocks-in-brackets — one layout rule for a body after `:` inside brackets; read before changing parser bodies, cursor regions or §2.1 continuation
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [design, parser, layout]
---

# Indented bodies inside brackets

## The rule (spec §2.1)

Inside brackets, a body after a header's `:` (match, select, if/elif/else, a case, any construct parsed through
the common body path) whose next line stands deeper than the header's line opens an indented block, as it does
outside brackets. The block ends at the first line not deeper than its column, or at the list's closer, and ends
its item there, as a block ends a statement outside brackets: that line holds the next item, a `,`, the closer, or
the `elif`/`else` continuing an `if`; an operator or postfix there is an error (2001). A `,` on the block's last
line is inside the block, so it is an error; only the closer ends the block on that line. A body whose next line
is not deeper reads as today: one line, stretched by continuation.

```ista
fn badges(status: Status) -> Array<String>:
  [
    "Leave"
    match status:
      case Waiting: "waiting"
      case Done: "done"
    "after"
  ]
```

## Shape

- One path: `parseBodyOf` (`grammar/layout/bodies.ts`) takes the indented-block branch inside brackets too, by
  knowing whether the next token starts a line in a list region. No match- or select-only path.
- The block's end: a block opened inside a bracket region ends at any shallower line. A block ending there is
  not a stray dedent (no 2009): `Cursor.enclosingBlockColumn` stops at the nearest list/bracket region instead of
  reaching the enclosing function body's block.
- Where a block ended is recorded on the list region (`blockEnd`, restored by mark/reset), and the list's
  item-break rule (`grammar/layout/item-breaks.ts`) reads it as a separator: the one home of "a block in brackets
  ends its item".
- Unchanged: §3.2 (no indented value opens inside brackets), lambda bodies (`fn x:` stays one expression; braces
  give it several statements).
- Formatter: a `match`'s and a `select`'s cases stand on lines of their own inside brackets too (`brackets.ts`'s
  standing table), so the printed form reparses to the same tree.

## Consequences

- A misindented line inside `{…}` braces inside brackets reads as outside the block (then "expected `}`")
  instead of a stray dedent: malformed code only.
- Incremental reuse compares body spans; bodies in brackets now become blocks, which its sweep covers.
