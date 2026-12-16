/**
 * Renaming declarations in single programs: every name spelled anew, shorthands spelled out, keys
 * naming a field renamed with it, and each refusal with its reason.
 */

import { describe, expect, it } from 'vitest';
import type { Program } from '../../../compiler/program/program.ts';
import type { NamePlace } from './declarations.ts';
import { spanOfUse } from './declarations.ts';
import { navigable, renamed } from './navigation.test-kit.ts';
import { renamingAt } from './rename.ts';

const pair = 'struct Pair:\n  first: Int\n  second: Int\n';

function refusalOf(program: Program, use: NamePlace): string | undefined {
  const renaming = renamingAt(program, use.module, spanOfUse(program, use).start);
  return renaming?.kind === 'refused' ? renaming.reason : undefined;
}

describe('renaming', () => {
  it("spells a loop's label anew at the exits naming it, not another loop's (§11.1)", () => {
    const { program, named } = navigable({
      main: 'fn f(xs: Array<Int>):\n  outer: for x in xs:\n    break outer\n  outer: while true:\n    break outer\n',
    });
    expect(renamed(program, named('main', 'outer', 1), 'rows')).toEqual({
      main: 'fn f(xs: Array<Int>):\n  rows: for x in xs:\n    break rows\n  outer: while true:\n    break outer\n',
    });
  });

  it('spells a field anew where a rest binding of its struct reads it (§11.3)', () => {
    const { program, named } = navigable({
      main: 'struct Page { views: Int, draft: Bool }\nfn a(p: Page) -> Int:\n  const struct{draft, ...rest} = p\n  rest.views\nfn b(p: Page) -> Int:\n  match p:\n    case Page{draft, ...rest}: rest.views\n',
    });
    expect(renamed(program, named('main', 'views', 0), 'hits')).toEqual({
      main: 'struct Page { hits: Int, draft: Bool }\nfn a(p: Page) -> Int:\n  const struct{draft, ...rest} = p\n  rest.hits\nfn b(p: Page) -> Int:\n  match p:\n    case Page{draft, ...rest}: rest.hits\n',
    });
  });

  it("refuses a declaration a module's `*` imports make ambiguous where it uses the name (§13.1)", () => {
    const { program, named } = navigable({
      main: "import * from '/pkg/lib'\nimport * from '/pkg/other'\nfn f(n: Int) -> Bool: n is limit\n",
      lib: 'const limit = 3\n',
      other: 'fn limit() -> Int: 3\n',
    });
    expect(refusalOf(program, named('other', 'limit'))).toContain('ambiguous');
    expect(refusalOf(program, named('lib', 'limit'))).toContain('ambiguous');
  });

  it("refuses a block's `it`, which no text declares (§6.5)", () => {
    const { program, named } = navigable({
      main: 'fn main() -> Array<Int>: [1].map { it * 2 }\n',
    });
    expect(refusalOf(program, named('main', 'it', 0))).toContain('names no declaration');
  });

  it('spells every name of a declaration anew, in every module', () => {
    const { program, named } = navigable({
      main: "import tally from '/pkg/lib'\nfn main() -> Int: tally(1)\n",
      lib: 'fn tally(x: Int) -> Int: x\n',
    });
    expect(renamed(program, named('main', 'tally', 1), 'count')).toEqual({
      main: "import count from '/pkg/lib'\nfn main() -> Int: count(1)\n",
      lib: 'fn count(x: Int) -> Int: x\n',
    });
  });

  it('renames an export by its name in a renaming import, and an alias with its uses alone', () => {
    const { program, named } = navigable({
      main: "import tally as count from '/pkg/lib'\nfn main() -> Int: count(1) + count(2)\n",
      lib: 'fn tally(x: Int) -> Int: x\n',
    });
    const exportRenamed = {
      main: "import total as count from '/pkg/lib'\nfn main() -> Int: count(1) + count(2)\n",
      lib: 'fn total(x: Int) -> Int: x\n',
    };
    expect(renamed(program, named('lib', 'tally'), 'total')).toEqual(exportRenamed);
    expect(renamed(program, named('main', 'tally'), 'total')).toEqual(exportRenamed);
    const aliasRenamed = {
      main: "import tally as sum from '/pkg/lib'\nfn main() -> Int: sum(1) + sum(2)\n",
    };
    expect(renamed(program, named('main', 'count'), 'sum')).toEqual(aliasRenamed);
    expect(renamed(program, named('main', 'count', 2), 'sum')).toEqual(aliasRenamed);
  });

  it("renames a name a parameter's pattern binds, spelling its field's shorthand out", () => {
    const point = 'struct Point { x: Int, y: Int }\n';
    const { program, named } = navigable({
      main: `${point}fn norm(Point{x, y} as p) -> Int: x + y + p.x\n`,
    });
    expect(renamed(program, named('main', 'x', 2), 'px')).toEqual({
      main: `${point}fn norm(Point{x as px, y} as p) -> Int: px + y + p.x\n`,
    });
    expect(renamed(program, named('main', 'p', 1), 'point')).toEqual({
      main: `${point}fn norm(Point{x, y} as point) -> Int: x + y + point.x\n`,
    });
  });

  it("spells a literal's shorthand out, for its field or its variable", () => {
    const { program, named } = navigable({
      main: `${pair}fn f(first: Int) -> Pair: Pair{first, second: 2}\n`,
    });
    expect(renamed(program, named('main', 'first'), 'head')).toEqual({
      main: 'struct Pair:\n  head: Int\n  second: Int\nfn f(first: Int) -> Pair: Pair{head: first, second: 2}\n',
    });
    expect(renamed(program, named('main', 'first', 2), 'head')).toEqual({
      main: `${pair}fn f(head: Int) -> Pair: Pair{first: head, second: 2}\n`,
    });
  });

  it("spells a pattern's shorthand out, for its field or its variable", () => {
    const { program, named } = navigable({
      main: `${pair}fn f(p: Pair) -> Int:\n  match p:\n    case Pair{first}: first\n`,
    });
    expect(renamed(program, named('main', 'first'), 'head')).toEqual({
      main: 'struct Pair:\n  head: Int\n  second: Int\nfn f(p: Pair) -> Int:\n  match p:\n    case Pair{head as first}: first\n',
    });
    expect(renamed(program, named('main', 'first', 1), 'head')).toEqual({
      main: `${pair}fn f(p: Pair) -> Int:\n  match p:\n    case Pair{first as head}: head\n`,
    });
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

  it('counts an anonymous indented value as the anonymous struct its braces would write (§5.2)', () => {
    const refusal = (value: string) => {
      const { program, named } = navigable({ main: `struct Size { width: Int }\n${value}` });
      return refusalOf(program, named('main', 'width'));
    };
    const braces = refusal('const s: Size = struct{width: 1}\n');
    expect(braces).toContain('anonymous struct');
    expect(refusal('const s: Size =\n  width: 1\n')).toBe(braces);
  });

  it('renames the String literals that name a field as its key, and only those (§5.2)', () => {
    const { program, named } = navigable({
      main: [
        'struct Settings { retries: Int, region: String, zone: String }',
        'type Retries = Settings["retries"]',
        'struct Entry<S: {}, K in keyof(S)> { key: K, value: S[K] }',
        'type AnyEntry<S: {}> = { [K in keyof(S)]: Entry<S, K> }[keyof(S)]',
        'fn pick<S: {}, K in keyof(S)>(s: S, k: K) -> S[K]: s[k]',
        'fn read(s: Settings) -> String:',
        '  const which: keyof(Settings) = "region"',
        '  const label = "zone"',
        '  const e: AnyEntry<Settings> = Entry{key: "region", value: "eu"}',
        '  `${s[which]}${s["zone"]}${label}${e.key}${pick(s, "region")}`',
        '',
      ].join('\n'),
    });
    expect(renamed(program, named('main', 'retries'), 'tries')).toEqual({
      main: expect.stringContaining('type Retries = Settings["tries"]'),
    });
    const regionRenamed = renamed(program, named('main', 'region'), 'area');
    for (const renamedUse of ['keyof(Settings) = "area"', 'Entry{key: "area"', 'pick(s, "area")']) {
      expect(regionRenamed).toEqual({ main: expect.stringContaining(renamedUse) });
    }
    const zoneRenamed = renamed(program, named('main', 'zone'), 'place');
    for (const spelled of ['s["place"]', 'const label = "zone"']) {
      expect(zoneRenamed).toEqual({ main: expect.stringContaining(spelled) });
    }
  });

  it('renames a key given as a type argument, and one a literal pattern matches (§5.2, §11.3)', () => {
    const { program, named } = navigable({
      main: [
        'struct Settings { retries: Int, region: String }',
        'struct Entry<S: {}, K in keyof(S)> { key: K, value: S[K] }',
        'fn kinds(s: Settings) -> String:',
        '  const e: Entry<Settings, "region"> = Entry{key: "region", value: "eu"}',
        '  let out = e.value',
        '  for k, _ in ...s:',
        '    match k:',
        '      case "region": out = `${out}!`',
        '      case _: out = out',
        '  out',
        '',
      ].join('\n'),
    });
    const regionRenamed = renamed(program, named('main', 'region'), 'area');
    for (const renamedUse of ['Entry<Settings, "area">', 'case "area"']) {
      expect(regionRenamed).toEqual({ main: expect.stringContaining(renamedUse) });
    }
  });

  it('renames a key in a union of keys, compared with a loop key, `is` it, or given for an explicit member', () => {
    const { program, named } = navigable({
      main: [
        'struct Settings { retries: Int, region: String }',
        'fn pick<S: {}, K in keyof(S)>(s: S, k: K) -> S[K]: s[k]',
        'fn either(x: Settings["retries" | "region"]) -> Settings["retries" | "region"]: x',
        'fn kinds(s: Settings) -> Int:',
        '  let n = 0',
        '  for k, _ in ...s:',
        '    if k == "region": n += 1',
        '    if k is "region": n += 2',
        '  n + pick<Settings, "retries">(s, "retries")',
        '',
      ].join('\n'),
    });
    const regionRenamed = renamed(program, named('main', 'region'), 'area');
    for (const renamedUse of ['"retries" | "area"]', 'k == "area"', 'k is "area"']) {
      expect(regionRenamed).toEqual({ main: expect.stringContaining(renamedUse) });
    }
    const retriesRenamed = renamed(program, named('main', 'retries'), 'tries');
    expect(retriesRenamed).toEqual({ main: expect.stringContaining('(s, "tries")') });
  });

  it('renames a key given as a type argument to a struct literal, a call or an alias', () => {
    const { program, named } = navigable({
      main: [
        'struct Settings { retries: Int, region: String }',
        'struct Entry<S: {}, K in keyof(S)> { key: K, value: S[K] }',
        'type Of<S: {}, K in keyof(S)> = Entry<S, K>',
        'fn pick<S: {}, K in keyof(S)>(s: S, k: K) -> S[K]: s[k]',
        'fn kinds(s: Settings, o: Of<Settings, "region">) -> String:',
        '  const e = Entry<Settings, "region">{key: "region", value: "eu"}',
        '  `${e.value}${pick<Settings, "region">(s, "region")}${o.value}`',
        '',
      ].join('\n'),
    });
    const regionRenamed = renamed(program, named('main', 'region'), 'area');
    for (const renamedUse of [
      'Of<Settings, "area">',
      'Entry<Settings, "area">{key: "area"',
      'pick<Settings, "area">(s, "area")',
    ]) {
      expect(regionRenamed).toEqual({ main: expect.stringContaining(renamedUse) });
    }
  });

  it('renames a key given as a type argument to a variant call, with or without fields', () => {
    const { program, named } = navigable({
      main: [
        'struct Settings { retries: Int, region: String }',
        'enum Slot<S: {}, K in keyof(S)> { Empty, Full(key: K) }',
        'fn slots() -> (Slot<Settings, "region">, Slot<Settings, "region">):',
        '  (Slot.Empty<Settings, "region">(), Slot.Full<Settings, "region">("region"))',
        '',
      ].join('\n'),
    });
    const regionRenamed = renamed(program, named('main', 'region'), 'area');
    for (const renamedUse of [
      'Slot.Empty<Settings, "area">()',
      'Slot.Full<Settings, "area">("area")',
    ]) {
      expect(regionRenamed).toEqual({ main: expect.stringContaining(renamedUse) });
    }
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

describe('renaming what is named together with another declaration', () => {
  it('refuses one overload of a name imported or called with another', () => {
    const { program, named } = navigable({
      main: "import scale from '/pkg/lib'\nfn main() -> Int: scale(1) + Int(scale(2.0))\n",
      lib: 'fn scale(x: Int) -> Int: x\nfn scale(x: Float) -> Float: x\n',
    });
    expect(renamed(program, named('lib', 'scale'), 'scaleInt')).toMatchObject({ kind: 'refused' });
    expect(renamed(program, named('main', 'scale', 1), 'scaleInt')).toMatchObject({
      kind: 'refused',
    });
  });

  it('renames the function a shorthand reads, spelling the shorthand out', () => {
    const { program, named } = navigable({
      main: 'struct Handler:\n  run: fn(Int) -> Int\nfn run(x: Int) -> Int: x\nfn handler() -> Handler: Handler{run}\n',
    });
    expect(renamed(program, named('main', 'run', 2), 'step')).toEqual({
      main: 'struct Handler:\n  run: fn(Int) -> Int\nfn step(x: Int) -> Int: x\nfn handler() -> Handler: Handler{run: step}\n',
    });
  });
});
