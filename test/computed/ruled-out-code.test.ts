/**
 * Code a pass rules out (spec §11.2 field loops, §11.1 `if` and `match`): a loop over a struct with no
 * fields still checks its body once, as code that never runs, its key and value of type `Never`,
 * whose operations report nothing (§4.1), so a mistake that doesn't depend on a field is still found,
 * and nothing runs.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { slowTestTimeout } from '../timeouts.ts';
import { codesOf, runMain } from '../written-types.test-kit.ts';
import { type GeneratedField, generatedFieldsArbitrary } from './computed.test-kit.ts';

describe('a loop over a struct with no fields', () => {
  it('checks its body once, so a mistake independent of the field is reported', () => {
    expect(
      codesOf(
        'struct Empty',
        'fn f(e: Empty) -> Int:',
        '  for k, v in ...e:',
        '    missing(1)',
        '  0',
      ),
    ).toEqual([5103]);
    expect(
      codesOf(
        'struct Empty',
        'fn f(e: Empty) -> Int:',
        '  const total = 0',
        '  for _, v in ...e:',
        '    total = v',
        '  total',
      ),
    ).toEqual([5008]);
    expect(
      codesOf(
        'struct Empty',
        'fn twice(n: Int) -> Int: n * 2',
        'fn f(e: Empty) -> Array<Int>:',
        '  [for k, _ in ...e: twice("k")]',
      ),
    ).toContain(5002);
  });

  it('accepts a body that fits any field, reads members of its value, and runs nothing', async () => {
    const declarations = ['struct Empty', 'trait Named:', '  fn name(self: Self) -> String'];
    const lines = [
      'let seen: Array<String> = []',
      'for k, v in ...Empty:',
      '  seen.push(`${k}:${v.name()}:${v.label}`)',
      'const keys = [for k, v in ...Empty: `${k}${v.size()}`]',
      'const copy: {} = struct{for k, v in ...Empty: [k]: v.inner}',
      '`${seen.length()}|${keys.length()}`',
    ];
    expect(codesOf(...declarations, 'fn f() -> ():', `  ${lines.join('\n  ')}`, '  ()')).toEqual(
      [],
    );
    expect(await runMain('String', lines.join('\n  '), declarations)).toBe('0|0');
  });
});

describe('a value of type Never', () => {
  const declarations = [
    'struct P { x: Int }',
    'fn stopped(flag: Bool) -> String:',
    '  if flag:',
    '    const n = panic("stop")',
    '    const sum = n.x + n.size() + -n',
    '    const text = `${n}${n[0]}${n.0}${n ?? 1}`',
    '    _ = n.y?.z',
    '    for k, v in ...n:',
    '      _ = `${k}${v.y}`',
    '    const label = match n:',
    '      case "a": "a"',
    '      case P{x}: `${x}`',
    '      case _: "other"',
    '    return `${sum}${text}${label}${n == "b"}${n < 3}${n is Int}`',
    '  "ran"',
  ];

  it('is operated on silently, and the code compiles and runs up to it', async () => {
    expect(codesOf(...declarations)).toEqual([]);
    expect(await runMain('String', 'stopped(false)', declarations)).toBe('ran');
  });

  it("still reports what doesn't depend on it, and decides no condition", () => {
    expect(
      codesOf(
        'struct Empty',
        'fn f(e: Empty) -> Int:',
        '  let total = 0',
        '  for k, v in ...e:',
        '    if k == "a":',
        '      total += v',
        '    missing(v)',
        '  total',
      ),
    ).toEqual([5103]);
  });
});

const mixed = ['struct Mixed { count: Int, name: String, size: Int }'];

describe('a condition decided by types', () => {
  it("rules out a field loop pass's branch, so each field's code is checked where it runs", async () => {
    const lines = [
      'const m = Mixed{count: 2, name: "x", size: 5}',
      'let total = 0',
      'let names: Array<String> = []',
      'for k, v in ...m:',
      '  if k == "count" or k == "size":',
      '    total += v',
      '  elif k == "name":',
      '    names = [...names, v]',
      'let seen = ""',
      'for k, v in ...m:',
      '  match k:',
      '    case "name": seen = `${seen}${v.length()}`',
      '    case _: seen = `${seen}+`',
      '`${total}|${names.join(",")}|${seen}`',
    ];
    expect(codesOf(...mixed, 'fn f() -> String:', `  ${lines.join('\n  ')}`)).toEqual([]);
    expect(await runMain('String', lines.join('\n  '), mixed)).toBe('7|x|+1+');
  });

  it('is warned of where it rules out code everywhere, and outside a loop too', () => {
    expect(
      codesOf(
        ...mixed,
        'fn f(m: Mixed) -> Int:',
        '  let total = 0',
        '  for k, v in ...m:',
        '    if k == "missing":',
        '      total += v',
        '  const k: "x" = "x"',
        '  if k == "y":',
        '    total = "ill-typed"',
        '  total',
      ),
    ).toEqual([5009, 5421, 5421]);
  });

  it('leaves a case it rules out out of what the cases cover', () => {
    const lines = ['fn f(x: "a" | "b") -> Int:', '  match x:', '    case "c": 1', '    case _: 2'];
    expect(codesOf(...lines)).not.toContain(5401);
  });

  it("is decided false over the others' key for a name the constraint lists", async () => {
    const declarations = [
      'fn sizes<S is struct { title: String, [_]: Int }>(s: S) -> Int:',
      '  let total = 0',
      '  for k, v in ...s:',
      '    if k != "title":',
      '      total += v',
      '  total',
      'struct Doc { title: String, pages: Int, notes: Int }',
    ];
    const body = 'sizes(Doc{title: "t", pages: 3, notes: 4})';
    expect(codesOf(...declarations)).toEqual([]);
    expect(await runMain('Int', body, declarations)).toBe(7);
  });
});

/** Code that type-checks only for a field of `type`, reading its value `v`. */
function onlyFor(type: GeneratedField['type'], v: string): string {
  switch (type) {
    case 'Int':
      return `\`\${${v} + 1}\``;
    case 'String':
      return `\`\${${v}.length()}\``;
    default:
      return `\`\${not ${v}}\``;
  }
}

describe('the commute law for decided conditions', () => {
  it('agrees: a generic loop instantiated, the loop over the struct, and the body by hand', {
    timeout: slowTestTimeout,
  }, async () => {
    const fieldsAndTarget = generatedFieldsArbitrary.chain((fields) =>
      fc.tuple(fc.constant(fields), fc.constantFrom(...fields.map((f) => f.name))),
    );
    await fc.assert(
      fc.asyncProperty(fieldsAndTarget, async ([fields, name]) => {
        const targetType = fields.find((f) => f.name === name)?.type ?? 'Int';
        const code = (v: string) => onlyFor(targetType, v);
        const constraint = fields.map((f) => `${f.name}: ${f.type}`).join(', ');
        const value = `Gen{${fields.map((f) => `${f.name}: ${f.value}`).join(', ')}}`;
        const declarations = [
          `struct Gen { ${constraint} }`,
          `fn generic<S is struct { ${constraint} }>(s: S) -> String:`,
          '  let out = "-"',
          '  for k, v in ...s:',
          `    if k == "${name}": out = ${code('v')}`,
          '  out',
          'fn concrete(s: Gen) -> String:',
          '  let out = "-"',
          '  for k, v in ...s:',
          `    if k == "${name}": out = ${code('v')}`,
          '  out',
          'fn byHand(s: Gen) -> String:',
          '  let out = "-"',
          ...fields
            .map((f) => f.name)
            .sort()
            .map((field) => `  if "${field}" == "${name}": out = ${code(`s.${field}`)}`),
          '  out',
        ];
        const body = `\`\${generic(${value})}|\${concrete(${value})}|\${byHand(${value})}\``;
        const [generic, concrete, byHand] = String(
          await runMain('String', body, declarations),
        ).split('|');
        expect([generic, byHand]).toEqual([concrete, concrete]);
        expect(codesOf(...declarations).filter((each) => each !== 5421 && each !== 5009)).toEqual(
          [],
        );
      }),
      { numRuns: 12 },
    );
  });
});

describe('a member parameter compared with a literal no member is', () => {
  it('compares, always unequal, and a case of it is ruled out', async () => {
    const declarations = [
      'fn typo<K in "a" | "b">(k: K) -> String:',
      '  match k:',
      '    case "c": k.missing()',
      '    case _: "other"',
      'fn typoEquals<K in "a" | "b">(k: K) -> Bool:',
      '  k == "c"',
    ];
    expect(codesOf(...declarations)).toEqual([5422, 5421]);
    expect(await runMain('String', '`${typo("a")}|${typoEquals("b")}`', declarations)).toBe(
      'other|false',
    );
  });
});

describe('== between two types of one value each, the same one (Q94)', () => {
  // §11.1: a declaration that holds one value does so wherever it stands, beside itself too.
  it('is always true for products naming one declaration twice', () => {
    const declarations = [
      'struct Marker',
      'struct Two { a: Marker, b: Marker }',
      'struct Box<T> { v: T }',
      'fn pairs(a: (Marker, Marker), b: (Marker, Marker)) -> Bool: a == b',
      'fn twos(a: Two, b: Two) -> Bool: a == b',
      'fn boxes(a: (Box<Marker>, Box<None>), b: (Box<Marker>, Box<None>)) -> Bool: a == b',
      'fn nested(a: Box<Box<Unit>>, b: Box<Box<Unit>>) -> Bool: a == b',
    ];
    expect(codesOf(...declarations)).toEqual([5421, 5421, 5421, 5421]);
  });

  it('is always true for a struct, a shape and an enum of one variant whose parts each hold one', () => {
    const declarations = [
      'struct W { u: Unit }',
      'struct Tagged { kind: "a" }',
      'enum One { A }',
      'struct Chain { next: Chain? }',
      'fn ws(a: W, b: W) -> Bool: a == b',
      'fn tags(a: Tagged, b: Tagged) -> Bool: a == b',
      'fn ones(a: One, b: One) -> Bool: a == b',
      'fn shapes(a: { kind: "a" }, b: { kind: "a" }) -> Bool: a == b',
      'fn chains(a: Chain, b: Chain) -> Bool: a == b',
    ];
    expect(codesOf(...declarations)).toEqual([5421, 5421, 5421, 5421]);
  });

  it('is always true for a struct with no field, Unit and a tuple of literals, never a shared struct', () => {
    const declarations = [
      'struct Marker',
      'shared struct Cell',
      'fn markers(a: Marker, b: Marker) -> Bool: a == b',
      'fn units(a: Unit, b: Unit) -> Bool: a == b',
      'fn pairs(a: (1, "x"), b: (1, "x")) -> Bool: a == b',
      'fn cells(a: Cell, b: Cell) -> Bool: a == b',
    ];
    expect(codesOf(...declarations)).toEqual([5421, 5421, 5421]);
  });

  it('is always true for products of them and a generic struct with no field, never with a type parameter or a handle', async () => {
    const declarations = [
      'struct Marker',
      'struct Tag<T>',
      'extern struct Handle',
      'fn products(a: (Marker, None, ()), b: (Marker, None, ())) -> Int: if a == b: 1 else: 2',
      'fn tags<T>(a: Tag<T>, b: Tag<T>) -> Bool: a != b',
      'fn held<T>(a: (T, Marker), b: (T, Marker)) -> Bool: a == b',
      'fn handles(a: Handle, b: Handle) -> Bool: a == b',
    ];
    expect(codesOf(...declarations)).toEqual([5421, 5421]);
    const body =
      'products((Marker, none, ()), (Marker, none, ())) * 10 + (if tags<Int>(Tag, Tag): 1 else: 2)';
    expect(
      await runMain(
        'Int',
        body,
        declarations.filter((line) => !line.includes('Handle')),
      ),
    ).toBe(12);
  });
});
