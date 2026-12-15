/**
 * An edit of a declaration a `match` reads is answered as a checker made afresh answers it (§11.3,
 * §11.4): what a pattern selects, covers and leaves missing is read again from the edited enum,
 * struct or alias, in a module the edit never touched. Each row edits the library only, so the
 * checker of the second program takes over whatever it can of the first's `match`.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { ownModules } from '../../../program/program.test-kit.ts';
import { checkedApart } from '../../check.test-kit.ts';
import { answered, checkedRevision } from '../../revisions.test-kit.ts';

const header = "import E, L, Box, Pt, Num from '/pkg/lib'\n";

const library = [
  'enum E { A, B(n: Int), C(s: String, ok: Bool) }',
  'enum L { Nil, Cons(head: Bool, tail: L) }',
  'struct Box<T> { value: T }',
  'type Pt = { x: Int, y: Int }',
  'type Num = 1 | 2 | 3',
  '',
].join('\n');

const rows: readonly {
  readonly rule: string;
  readonly main: string;
  readonly edit: readonly [before: string, after: string];
  /** The codes the edited program reports in `main.ista`: the edit must show in the answer. */
  readonly reports: readonly number[];
}[] = [
  {
    rule: 'a variant added to an enum a match covers is a missing value',
    main: 'fn f(x: E) -> Int:\n  match x:\n    case A: 1\n    case B(n): n\n    case C(s, ok): 2\n',
    edit: ['C(s: String, ok: Bool) }', 'C(s: String, ok: Bool), Z }'],
    reports: [5400],
  },
  {
    rule: 'a variant removed from an enum leaves its case unreachable',
    main: 'fn f(x: E) -> Int:\n  match x:\n    case A: 1\n    case B(n): n\n    case C(s, ok): 2\n',
    edit: ['B(n: Int), C(s: String, ok: Bool)', 'B(n: Int)'],
    reports: [5401],
  },
  {
    rule: 'a recursive enum gaining a variant changes the nested witnesses',
    main: 'fn f(x: L) -> Int:\n  match x:\n    case Nil: 0\n    case Cons(true, _): 1\n    case Cons(false, Nil): 2\n    case Cons(false, Cons(_, _)): 3\n',
    edit: ['Cons(head: Bool, tail: L)', 'Cons(head: Bool, tail: L), Two(a: L, b: L)'],
    reports: [5400],
  },
  {
    rule: 'a type argument selects an instance of a generic struct whose field the edit renames, so its pattern names a field no value has',
    main: 'fn f(x: Box<Int> | Box<String>) -> Int:\n  match x:\n    case Box<Int>{value}: value\n    case Box<String>{value}: 2\n',
    edit: ['struct Box<T> { value: T }', 'struct Box<T> { other: T }'],
    reports: [5013],
  },
  {
    rule: 'an alias of a anonymous struct losing a field no longer has the field its pattern takes',
    main: 'fn f(x: Pt | Int) -> Int:\n  match x:\n    case Pt{x, y}: x + y\n    case Int: 0\n',
    edit: ['{ x: Int, y: Int }', '{ x: Int }'],
    reports: [5013],
  },
  {
    rule: 'literal cases leave a missing value after an alias widens to Int',
    main: 'fn f(x: Num) -> Int:\n  match x:\n    case 1: 1\n    case 2: 2\n    case 3: 3\n',
    edit: ['1 | 2 | 3', 'Int'],
    reports: [5400],
  },
];

describe('an edit of what a match reads in another module', () => {
  it.each(rows)('$rule', ({ main, edit: [before, after], reports }) => {
    expect(library).toContain(before);
    const first = stdProgramOf({ 'main.ista': header + main, lib: library });
    const second = stdProgramOf(
      { 'main.ista': header + main, lib: library.replace(before, after) },
      first,
    );
    const previous = checkedRevision(first, ownModules);
    const incremental = answered(checkedApart(second, { previous }));
    expect(incremental).toEqual(answered(checkedApart(second)));
    const seen = [...incremental.diagnostics.values()].flat().map(({ code }) => code);
    expect(seen).toEqual(expect.arrayContaining([...reports]));
  });
});
