/**
 * Renaming declarations in single programs: every name spelled anew, shorthands spelled out, keys
 * naming a field renamed with it; the refusals are rename-refusals.test.ts's.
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

  it('spells every name of a declaration anew, in every module', () => {
    const { program, named } = navigable({
      main: "from '/pkg/lib' import tally\nfn main() -> Int: tally(1)\n",
      lib: 'fn tally(x: Int) -> Int: x\n',
    });
    expect(renamed(program, named('main', 'tally', 1), 'count')).toEqual({
      main: "from '/pkg/lib' import count\nfn main() -> Int: count(1)\n",
      lib: 'fn count(x: Int) -> Int: x\n',
    });
  });

  it('renames an export by its name in a renaming import, and an alias with its uses alone', () => {
    const { program, named } = navigable({
      main: "from '/pkg/lib' import tally as count\nfn main() -> Int: count(1) + count(2)\n",
      lib: 'fn tally(x: Int) -> Int: x\n',
    });
    const exportRenamed = {
      main: "from '/pkg/lib' import total as count\nfn main() -> Int: count(1) + count(2)\n",
      lib: 'fn total(x: Int) -> Int: x\n',
    };
    expect(renamed(program, named('lib', 'tally'), 'total')).toEqual(exportRenamed);
    expect(renamed(program, named('main', 'tally'), 'total')).toEqual(exportRenamed);
    const aliasRenamed = {
      main: "from '/pkg/lib' import tally as sum\nfn main() -> Int: sum(1) + sum(2)\n",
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

  it('counts an anonymous indented value as the anonymous struct its braces would write (§5.2)', () => {
    const refusal = (value: string) => {
      const { program, named } = navigable({ main: `struct Size { width: Int }\n${value}` });
      return refusalOf(program, named('main', 'width'));
    };
    const braces = refusal('const s: Size = struct{width: 1}\n');
    expect(braces).toContain('anonymous struct');
    expect(refusal('const s: Size =\n  width: 1\n')).toBe(braces);
  });

  it('leaves the field of an anonymous struct type matching the struct by shape alone (§5.2)', () => {
    // As TypeScript does: the type names no declaration, so `copy` stops fitting once renamed.
    const declarations = [
      'struct Settings { retries: Int, region: String, debug: Bool }',
      'const struct{debug, ...base} = Settings{retries: 2, region: "eu", debug: true}',
    ];
    const copy =
      '\nfn f() -> String:\n  const copy: { region: String, retries: Int } = struct{for k, v in ...base: [k]: v}\n  copy.region\n';
    const { program, named } = navigable({ main: `${declarations.join('\n')}${copy}` });
    expect(renamed(program, named('main', 'retries'), 'attempts')).toEqual({
      main: `${declarations.join('\n').replaceAll('retries', 'attempts')}${copy}`,
    });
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

  it('renames the keys given for a key set, as type arguments or as a value (§5.2, §8.1)', () => {
    const { program, named } = navigable({
      main: [
        'struct Settings { retries: Int, region: String }',
        'fn width<S: {}, K: keyof(S)>(s: Pick<S, K>) -> Int: 1',
        'fn named<S: {}, K: keyof(S)>(s: S, k: K) -> K: k',
        'fn read(s: Settings, p: Pick<Settings, "retries" | "region">) -> Int:',
        '  _ = named(s, "region")',
        '  width<Settings, "retries" | "region">(p)',
        '',
      ].join('\n'),
    });
    const regionRenamed = renamed(program, named('main', 'region'), 'area');
    for (const renamedUse of [
      'p: Pick<Settings, "retries" | "area">',
      'named(s, "area")',
      'width<Settings, "retries" | "area">',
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
});

describe('renaming a field a mapped type makes of its keys', () => {
  it('spells anew the reads of a mapped field whose value reads no source (§5.2)', () => {
    const { program, named } = navigable({
      main: [
        'struct A { a: Int }',
        'struct B { b: Int }',
        'type Flat<S: { [_]: Int }> = { [F in keyof(S)]: Int }',
        'type Both<S: { [_]: Int }, T: { [_]: Int }> = { [F in keyof(S) | keyof(T)]: Int }',
        'fn read(r: Flat<A>, w: Both<A, B>) -> Int: r.a + w.a + w.b',
        '',
      ].join('\n'),
    });
    expect(renamed(program, named('main', 'a', 0), 'x')).toEqual({
      main: expect.stringContaining('r.x + w.x + w.b'),
    });
    expect(renamed(program, named('main', 'b', 0), 'y')).toEqual({
      main: expect.stringContaining('r.a + w.a + w.y'),
    });
  });
});

describe('renaming what is named together with another declaration', () => {
  it('refuses one overload of a name imported or called with another', () => {
    const { program, named } = navigable({
      main: "from '/pkg/lib' import scale\nfn main() -> Int: scale(1) + Int(scale(2.0))\n",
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
