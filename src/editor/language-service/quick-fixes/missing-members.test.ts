/**
 * "Declare missing members" (§8.2): applied to a type whose `implements` clause is unmet, it leaves
 * the module with nothing but the `todo()` warnings of its stubs; it declares nothing the author
 * must mend instead, and stands only on a clause.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../compiler/binder/bind.test-kit.ts';
import { diagnoseModule } from '../../../compiler/compile.ts';
import { idOf } from '../../../compiler/program/program.test-kit.ts';
import type { Program } from '../../../compiler/program/program.ts';
import { codesIn as codesInDiagnostics } from '../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { applyEdits } from '../../../foundation/text/edits.ts';
import { quickFixesAt } from './quick-fixes.ts';

/** `main` beside `others`, each the module of its key. */
function programOf(main: string, others: Readonly<Record<string, string>> = {}): Program {
  return stdProgramOf({ main, ...others });
}

/** The codes `main`'s module reports, beside `others`. */
function codesIn(main: string, others: Readonly<Record<string, string>> = {}): readonly number[] {
  return codesInDiagnostics(diagnoseModule(programOf(main, others), idOf('main')).diagnostics);
}

/** `main` with the fix the whole text is offered applied; undefined where none is. */
function fixed(main: string, others: Readonly<Record<string, string>> = {}): string | undefined {
  const offered = quickFixesAt(programOf(main, others), idOf('main'), {
    start: 0,
    end: main.length,
  }).filter(({ title }) => title === 'Declare missing members');
  const [fix, ...more] = offered;
  if (more.length > 0) {
    throw new Error('The fix was offered more than once.');
  }
  return fix?.kind === 'edits' ? applyEdits(main, fix.edits) : undefined;
}

const todoWarning = 5915;

/** The line importing `Area`, from whatever path names its module. */
const areaImport = /^import Area from '[^']+'$/mu;

describe('declaring missing members', () => {
  it.each([
    {
      what: 'traits, a static function among them, in the order the clause lists them',
      main: 'struct Version implements Comparable & Stringable & Default:\n    major: Int\n    minor: Int\n',
      declared: [
        'fn op_compare(left: Version, right: Version) -> Int: todo()',
        'fn toString(self: Version) -> String: todo()',
        'fn Version.default() -> Version: todo()',
      ],
    },
    {
      what: 'an extended trait, its own requirements, then its parts, each once',
      main: 'trait Ordered extends Comparable { fn least(self: Self) -> Self }\nstruct Rank implements Ordered & Comparable { n: Int }\n',
      declared: [
        'fn least(self: Rank) -> Rank: todo()',
        'fn op_compare(left: Rank, right: Rank) -> Int: todo()',
      ],
    },
    {
      what: 'a generic type, its type parameters and their conditions first',
      main: 'trait Shows:\n  fn show<U: Stringable>(self: Self, u: U) -> String\n  fn get label(self: Self) -> String\nstruct Box<T: Stringable> implements Shows { v: T }\n',
      declared: [
        'fn show<T: Stringable, U: Stringable>(self: Box<T>, u: U) -> String: todo()',
        'fn get label<T: Stringable>(self: Box<T>) -> String: todo()',
      ],
    },
    {
      what: 'a confined, marked and async requirement, its words kept',
      main: 'trait Sink:\n  confined ista fn put(self: Self)\n  async fn fetch(self: Self) -> Int\nstruct Mine implements Sink {}\n',
      declared: [
        'confined ista fn put(self: Mine) -> Unit: todo()',
        'async fn fetch(self: Mine) -> Int: todo()',
      ],
    },
    {
      what: 'a trait with type arguments, its parameters as the clause gives them',
      main: 'trait Turns<T> { fn convert(self: Self) -> T }\nstruct Label implements Turns<String> { s: String }\n',
      declared: ['fn convert(self: Label) -> String: todo()'],
    },
    {
      what: "a trait's default argument naming `Self`, as the type",
      main: 'trait Joins<T = Self> { fn join(self: Self, other: T) -> Self }\nstruct Bag implements Joins { n: Int }\n',
      declared: ['fn join(self: Bag, other: Bag) -> Bag: todo()'],
    },
    {
      what: "a requirement's type parameter, renamed where the type has one of its name",
      main: 'trait Maps { fn map<T>(self: Self, t: T) -> T }\nstruct Box<T> implements Maps { v: T }\n',
      declared: ['fn map<T, T2>(self: Box<T>, t: T2) -> T2: todo()'],
    },
    {
      what: 'a getter a trait requires as a field, on an enum',
      main: 'trait Labeled { label: String }\nenum Level implements Labeled & Stringable:\n  Low\n  High\n',
      declared: [
        'fn get label(self: Level) -> String: todo()',
        'fn toString(self: Level) -> String: todo()',
      ],
    },
  ])('declares $what', ({ main, declared }) => {
    expect(codesIn(main)).toContain(5101);
    const text = fixed(main);
    expect(text).toBe(`${main.trimEnd()}\n\n${declared.join('\n')}\n`);
    expect(codesIn(text ?? '').filter((code) => code !== todoWarning)).toEqual([]);
  });

  // Written only: no witness meets such a requirement yet (debts.md).
  it("writes a condition of a requirement's own type parameter naming `Self` as the type", () => {
    const main =
      'trait Turns<T> { fn turn(self: Self) -> T }\ntrait Joins { fn join<U: Turns<Self>>(self: Self, u: U) -> Self }\nstruct Bag implements Joins { n: Int }\n';
    expect(fixed(main)).toBe(`${main}\nfn join<U: Turns<Bag>>(self: Bag, u: U) -> Bag: todo()\n`);
  });

  it('imports a type a requirement names that the module does not see', () => {
    const clock =
      "import Duration from '/std/time'\ntrait Ticks { fn every(self: Self) -> Duration }\n";
    const main = "import Ticks from './clock'\nstruct Ticker implements Ticks {}\n";
    expect(codesIn(main, { clock })).toContain(5101);
    const text = fixed(main, { clock });
    expect(text).toBe(
      "import Ticks from './clock'\nimport Duration from '/std/time'\nstruct Ticker implements Ticks {}\n\nfn every(self: Ticker) -> Duration: todo()\n",
    );
    expect(codesIn(text ?? '', { clock }).filter((code) => code !== todoWarning)).toEqual([]);
  });

  it('declares for a trait whose type argument must meet a condition', () => {
    const main =
      'trait Holds<T: Stringable> { fn held(self: Self) -> T }\nstruct A implements Holds<Int> {}\n';
    expect(codesIn(main)).toContain(5101);
    const text = fixed(main);
    expect(text).toBe(`${main}\nfn held(self: A) -> Int: todo()\n`);
    expect(codesIn(text ?? '').filter((code) => code !== todoWarning)).toEqual([]);
  });

  it("imports a trait naming a requirement's own type parameter's condition, which the module does not see", () => {
    const shapes = 'trait Area { fn area(self: Self) -> Int }\n';
    const clock =
      "import Area from './shapes'\ntrait Ticks { fn every<D: Area>(self: Self, d: D) -> Int }\n";
    const main = "import Ticks from './clock'\nstruct T implements Ticks {}\n";
    const text = fixed(main, { clock, shapes });
    expect(text).toMatch(areaImport);
    expect(text).toContain('fn every<D: Area>(self: T, d: D) -> Int: todo()');
    expect(codesIn(text ?? '', { clock, shapes }).filter((code) => code !== todoWarning)).toEqual(
      [],
    );
  });

  it('writes the type an associated type of the clause stands for in a requirement naming it', () => {
    const main =
      'trait Keyed { type Key\n fn key(self: Self, from: Self.Key) -> Self.Key }\nstruct A implements Keyed { type Key = Int }\n';
    const text = fixed(main);
    expect(text).toBe(`${main}\nfn key(self: A, from: A.Key) -> A.Key: todo()\n`);
    expect(codesIn(text ?? '').filter((code) => code !== todoWarning)).toEqual([]);
  });

  it('imports what a stub names through an alias or in a bound, and nothing it does not name', () => {
    const clock =
      'trait Shows { fn show(self: Self) -> String }\nstruct Pt { x: Int }\ntype Pts = Array<Pt>\ntrait Applies:\n  fn apply<U: Shows>(self: Self, u: U) -> Int\n  fn items(self: Self) -> Pts\n';
    const main = "import Applies from './clock'\nstruct A implements Applies {}\n";
    const text = fixed(main, { clock });
    expect(text).toBe(
      "import Applies, Shows, Pts from './clock'\nstruct A implements Applies {}\n\nfn apply<U: Shows>(self: A, u: U) -> Int: todo()\nfn items(self: A) -> Pts: todo()\n",
    );
    expect(codesIn(text ?? '', { clock }).filter((code) => code !== todoWarning)).toEqual([]);
  });

  it('declares a field a shape asks of a getter a trait also requires, and no getter', () => {
    const main =
      'trait Shows { label: String }\nstruct A implements Shows & { label: String }:\n    y: Int\n';
    const text = fixed(main);
    expect(text).toBe(
      'trait Shows { label: String }\nstruct A implements Shows & { label: String }:\n    y: Int\n    label: String\n',
    );
    expect(codesIn(text ?? '')).toEqual([]);
  });

  it("keeps a comment closing the declaration's line on it", () => {
    const main = 'struct A implements Stringable {} # shown\n';
    expect(fixed(main)).toBe(`${main}\nfn toString(self: A) -> String: todo()\n`);
  });

  it('stands on a clause whose reading reports a mistake, declaring what it can', () => {
    const main =
      'struct A implements Stringable & { x: Int, [_]: Int, [_]: String }:\n    y: Int\n';
    expect(() => fixed(main)).not.toThrow();
  });

  it.each([
    [
      'after the last field of a one-line body',
      'shape Priced { price: Float, label: exactly String? }\nstruct Item implements Priced { n: Int }\n',
      'shape Priced { price: Float, label: exactly String? }\nstruct Item implements Priced { n: Int, label: String?, price: Float }\n',
    ],
    [
      'on lines of their own in an indented body',
      'shape Priced { price: Float }\nstruct Item implements Priced:\n  n: Int # count\n',
      'shape Priced { price: Float }\nstruct Item implements Priced:\n  n: Int # count\n  price: Float\n',
    ],
    [
      'before the associated types of an indented body holding no field, beside the stubs',
      'struct Rec implements Stringable & { y: Int }:\n    type Key = Int\n',
      'struct Rec implements Stringable & { y: Int }:\n    y: Int\n    type Key = Int\n\nfn toString(self: Rec) -> String: todo()\n',
    ],
    [
      'before the associated types of a one-line body holding no field',
      'struct Rec implements { y: Int } { type Key = Int }\n',
      'struct Rec implements { y: Int } { y: Int, type Key = Int }\n',
    ],
    [
      'in braces where the struct has no fields',
      'shape Priced { price: Float }\nstruct Item implements Priced\n',
      'shape Priced { price: Float }\nstruct Item implements Priced { price: Float }\n',
    ],
  ])('adds the fields a shape names one type for %s', (_, main, expected) => {
    expect(codesIn(main)).toContain(5134);
    const text = fixed(main);
    expect(text).toBe(expected);
    expect(codesIn(text ?? '').filter((code) => code !== todoWarning)).toEqual([]);
  });
});

describe('declaring missing members leaves alone', () => {
  it.each([
    [
      5101,
      'a witness giving the wrong result',
      'trait Shows { fn show(self: Self) -> String }\nstruct A implements Shows {}\nfn show(self: A) -> Int: 1\n',
    ],
    [
      5101,
      'an ambiguous witness',
      'trait Shows { fn show(self: Self) -> String }\nstruct A implements Shows {}\nfn show<T>(self: A, x: T = 1) -> String: ""\nfn show<U>(self: A, y: U = 2) -> String: ""\n',
    ],
    [5101, 'a missing associated type', 'trait Keyed { type Key }\nstruct A implements Keyed {}\n'],
    [
      5101,
      'a function naming an associated type the type lacks',
      'trait Keyed { type Key\n fn key(self: Self) -> Self.Key }\nstruct A implements Keyed {}\n',
    ],
    [
      5134,
      'a shape entry naming a condition',
      'shape Tagged { tag: Stringable }\nstruct A implements Tagged {}\n',
    ],
  ])('%i for %s', (code, _, main) => {
    expect(codesIn(main)).toContain(code);
    expect(fixed(main)).toBeUndefined();
  });

  it('is refused where a type a stub names means something else in the module', () => {
    const clock =
      "import Duration from '/std/time'\ntrait Ticks { fn every(self: Self) -> Duration }\n";
    const main =
      "import Ticks from './clock'\nstruct Duration { n: Int }\nstruct T implements Ticks {}\n";
    const fixes = quickFixesAt(programOf(main, { clock }), idOf('main'), {
      start: 0,
      end: main.length,
    });
    expect(fixes).toEqual([
      {
        kind: 'refused',
        title: 'Declare missing members',
        reason: "'Duration' names something else in this module.",
      },
    ]);
  });

  it('a type with no clause, which says nothing of what it means to meet', () => {
    const main =
      'trait Shows { fn show(self: Self) -> String }\nstruct A {}\nfn f<T: Shows>(x: T): ()\nfn g(): f(A{})\n';
    expect(codesIn(main)).toContain(5101);
    expect(fixed(main)).toBeUndefined();
  });
});
