/**
 * Renaming refused in single programs: each rename that could change what a program means, with
 * the reason it gives (rename.ts banner).
 */

import { describe, expect, it } from 'vitest';
import type { Program } from '../../../compiler/program/program.ts';
import type { NamePlace } from './declarations.ts';
import { spanOfUse } from './declarations.ts';
import { navigable, renamed } from './navigation.test-kit.ts';
import { renamingAt } from './rename.ts';

function refusalOf(program: Program, use: NamePlace): string | undefined {
  const renaming = renamingAt(program, use.module, spanOfUse(program, use).start);
  return renaming?.kind === 'refused' ? renaming.reason : undefined;
}

describe('renaming refuses', () => {
  it("refuses a declaration a module's `*` imports make ambiguous where it uses the name (§13.1)", () => {
    const { program, named } = navigable({
      main: "import * from '/pkg/lib'\nimport * from '/pkg/other'\nfn f(n: Int) -> Bool: n is limit\n",
      lib: 'const limit = 3\n',
      other: 'fn limit() -> Int: 3\n',
    });
    expect(refusalOf(program, named('other', 'limit'))).toContain('ambiguous');
    expect(refusalOf(program, named('lib', 'limit'))).toContain('ambiguous');
    const unused = navigable({
      main: "import * from '/pkg/lib'\nimport * from '/pkg/other'\nfn f(n: Int) -> Int: n\n",
      lib: 'const limit = 3\n',
      other: 'fn limit() -> Int: 3\n',
    });
    expect(refusalOf(unused.program, unused.named('other', 'limit'))).toBeUndefined();
  });

  it("refuses a block's `it`, which no text declares (§6.5)", () => {
    const { program, named } = navigable({
      main: 'fn main() -> Array<Int>: [1].map { it * 2 }\n',
    });
    expect(refusalOf(program, named('main', 'it', 0))).toContain('names no declaration');
  });

  it("refuses an anonymous struct's field, and a struct's whose field names an anonymous struct has (§5.2)", () => {
    const { program, named } = navigable({
      main: 'type Point = { x: Int, y: Int }\nstruct Pixel { y: Int, x: Int }\nshared struct Lease { name: String }\nfn f(v: { name: String }) -> String: v.name\nstruct Size { width: Int }\n',
    });
    for (const use of [named('main', 'x'), named('main', 'x', 1), named('main', 'name')]) {
      expect(refusalOf(program, use)).toContain('anonymous struct');
    }
    expect(refusalOf(program, named('main', 'width'))).toBeUndefined();
  });

  it('refuses an associated type a trait requires by its name', () => {
    const { program, named } = navigable({
      main: [
        'trait Keyed:',
        '  type Key',
        'struct User:',
        '  id: Int',
        '  type Key = Int',
        '  type Other = String',
        '',
      ].join('\n'),
    });
    expect(refusalOf(program, named('main', 'Key', 1))).toContain('trait');
    expect(refusalOf(program, named('main', 'Other'))).toBeUndefined();
  });

  it('refuses a field a shape names, in a bound or a type `match` case (§8.1)', () => {
    const { program, named } = navigable({
      main: [
        'struct Page:',
        '  title: String',
        '  body: String',
        '  id: Int',
        'fn show<S: { title: String, [_]: Stringable }>(s: S) -> String: s.title',
        'type IdOf<D> = match D:',
        '  case { id: infer K }: K',
        '',
      ].join('\n'),
    });
    expect(refusalOf(program, named('main', 'title'))).toContain('a trait or a shape');
    expect(refusalOf(program, named('main', 'id'))).toContain('a trait or a shape');
    expect(refusalOf(program, named('main', 'body'))).toBeUndefined();
  });

  it('refuses a field of a struct type a condition or `any` reads as a shape, through an alias too (proposal 22, Rule 1)', () => {
    const fields = (reading: string) => {
      const { program, named } = navigable({
        main: [
          'struct Point { x: Int, y: Int }',
          'struct Point3 { x: Int, y: Int, z: Int }',
          'type Flat = Point',
          reading,
          '',
        ].join('\n'),
      });
      return ['x', 'z'].map((field) => refusalOf(program, named('main', field)));
    };
    for (const reading of [
      'fn norm<P extends Point>(p: P) -> Int: p.x',
      'fn norm<P extends Flat>(p: P) -> Int: p.x',
      'fn first(p: any(Point)) -> Int: p.x',
      'type XOf<D> = match D:\n  case extends Point: Int',
    ]) {
      const [x, z] = fields(reading);
      expect(x).toContain('a trait or a shape');
      expect(z).toBeUndefined();
    }
  });

  it('refuses a field a shared struct and a struct share, the one spreading into the other (§5.4)', () => {
    const { program, named } = navigable({
      main: 'shared struct Lease { name: String }\nstruct Plain { name: String }\nstruct Other { size: Int }\nshared struct Cell { size: Int }\nshared struct Lone { count: Int }\n',
    });
    for (const use of [named('main', 'name'), named('main', 'name', 1), named('main', 'size')]) {
      expect(refusalOf(program, use)).toContain('anonymous struct');
    }
    expect(refusalOf(program, named('main', 'count'))).toBeUndefined();
  });

  it('refuses what std declares', () => {
    const { program, named } = navigable({ main: 'fn f() -> Result<Int>: Ok(1)\n' });
    expect(refusalOf(program, named('main', 'Ok'))).toContain('/std/prelude');
  });

  it('refuses a name a type may meet a trait by, or the language calls', () => {
    const { program, named } = navigable({
      main: 'trait Shows:\n  label: String\n  fn show(self: Self) -> String\nstruct Point:\n  label: String\nfn show(self: Point) -> String: self.label\nfn main(): 0\n',
    });
    for (const use of [
      named('main', 'show'),
      named('main', 'show', 1),
      named('main', 'label', 1),
      named('main', 'main'),
    ]) {
      expect(refusalOf(program, use)).toContain('trait');
    }
  });

  it("refuses renaming a method's receiver, or to a name the language reads", () => {
    const { program, named } = navigable({
      main: 'struct Box:\n  value: Int\nfn get(self: Box) -> Int: self.value\nfn put(box: Box) -> Int: box.value\n',
    });
    expect(refusalOf(program, named('main', 'self'))).toContain('method');
    for (const newName of ['toString', 'main', 'iterate']) {
      expect(renamed(program, named('main', 'get'), newName)).toMatchObject({ kind: 'refused' });
    }
    expect(renamed(program, named('main', 'box'), 'self')).toMatchObject({ kind: 'refused' });
    expect(renamed(program, named('main', 'box'), 'toString')).toEqual({
      main: 'struct Box:\n  value: Int\nfn get(self: Box) -> Int: self.value\nfn put(toString: Box) -> Int: toString.value\n',
    });
  });

  it('refuses a local function name that would capture an operator call', () => {
    const { program, named } = navigable({
      main: 'fn demo() -> Int:\n  fn combine(a: Int, b: Int) -> Int: a * b\n  op_add(2, 3)\n',
    });
    expect(renamed(program, named('main', 'combine'), 'op_add')).toMatchObject({ kind: 'refused' });
  });

  it('refuses a new name that is none, or changes privacy or case', () => {
    const { program, named } = navigable({ main: 'fn tally(x: Int) -> Int: x\n' });
    const tally = named('main', 'tally');
    for (const newName of ['', 'a b', 'if', '_', '1x', '_tally', 'Tally', 'tal-ly']) {
      expect(renamed(program, tally, newName)).toMatchObject({ kind: 'refused' });
    }
    expect(renamed(program, tally, 'count')).toEqual({ main: 'fn count(x: Int) -> Int: x\n' });
  });

  it("refuses a built-in type's name for a type or a variant", () => {
    const { program, named } = navigable({ main: 'struct Foo {}\nenum Shade { Dark, Light }\n' });
    for (const newName of ['Int', 'Never', 'Self']) {
      expect(renamed(program, named('main', 'Foo'), newName)).toMatchObject({ kind: 'refused' });
    }
    expect(renamed(program, named('main', 'Dark'), 'Bool')).toMatchObject({ kind: 'refused' });
    expect(renamed(program, named('main', 'Foo'), 'Bar')).toEqual({
      main: 'struct Bar {}\nenum Shade { Dark, Light }\n',
    });
  });

  it('has nothing to rename where no name stands', () => {
    const { program, named } = navigable({ main: 'fn tally(x: Int) -> Int: x\n' });
    expect(renamingAt(program, named('main', 'tally').module, 0)).toBeUndefined();
  });
});
