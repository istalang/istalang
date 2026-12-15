/**
 * Which types cross as JSON (§8.4, §17.4): those with codecs, declared or derived. A struct, an
 * enum, a tuple and a recursive type derive theirs from what they hold, and a literal type or a
 * union of literals its literals, and a host type its host's JSON when its type arguments cross; a
 * type declaring one codec has the other neither derived nor otherwise; a function, a handle, a map
 * whose keys aren't Stringable and a union that is neither optional nor of literals have none.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../stdlib/prelude/prelude.test-kit.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const declarations = [
  "import Encodable, Decodable, Json from '/std/json'",
  "import * as time from '/std/time'",
  'struct Point { x: Int }',
  'struct Tree { children: Array<Tree> }',
  'enum Shape:',
  '  Circle(radius: Float)',
  '  Dot',
  'struct Label { text: String }',
  'fn toJson(self: Label) -> Json: self.text',
  'struct Tagged { label: Label }',
  'extern struct Box<T>',
  'fn writes<T: Encodable>(of: T? = none) -> Int: 1',
  'fn reads<T: Decodable>(of: T? = none) -> Int: 1',
].join('\n');

/** Whether `type` is Encodable, and whether it is Decodable. */
function crossing(type: string): { readonly writes: boolean; readonly reads: boolean } {
  const meets = (check: string): boolean => {
    const { codes } = reported(`${declarations}\nfn main() -> Int: ${check}<${type}>()`);
    if (codes.some((code) => code !== checkerDiagnostics.notConforming.code)) {
      throw new Error(`Unexpected diagnostics ${codes.join(', ')} for ${type}`);
    }
    return codes.length === 0;
  };
  return { writes: meets('writes'), reads: meets('reads') };
}

describe('a type crossing as JSON', () => {
  it.each([
    ['Int', true, true],
    ['Unit', true, true],
    ['Json', true, true],
    ['Point', true, true],
    ['Tree', true, true],
    ['Shape', true, true],
    ['(Int, Point)', true, true],
    ['Array<Tree>?', true, true],
    ['Map<Int, Shape>', true, true],
    ['time.Duration', true, true],
    ['Label', true, false],
    ['Tagged', true, false],
    ['Array<Label>', true, false],
    ['Int??', true, true],
    ['fn() -> Int', false, false],
    ['Map<Point, Int>', false, false],
    ['Slot<Int>', false, false],
    ['Box<Int>', true, true],
    ['Box<fn() -> Int>', false, false],
    ['"draft"', true, true],
    ['true', true, true],
    ['"draft" | "sent"', true, true],
    ['1 | -1 | 42', true, true],
    ['("draft" | "sent")?', true, true],
    ['Point | None', true, true],
    ['"a" | 1', true, true],
    ['Int | String', false, false],
    ['Point | Shape', false, false],
    ['Int | String | None', false, false],
  ])('%s writes: %s, reads: %s', (type, writes, reads) => {
    expect(crossing(type)).toEqual({ writes, reads });
  });
});

describe('a codec found only by import', () => {
  it('declares none, so the type still derives both', () => {
    const main = [
      "import Encodable, Decodable from '/std/json'",
      "import toJson from '/pkg/codecs.ista'",
      'struct Point { x: Int }',
      'fn writes<T: Encodable>(of: T? = none) -> Int: 1',
      'fn reads<T: Decodable>(of: T? = none) -> Int: 1',
      'fn main() -> Int: writes<Point>() + reads<Point>()',
    ].join('\n');
    const codecs = [
      "import Json from '/std/json'",
      "import Point from '/pkg/main.ista'",
      'fn toJson(self: Point) -> Json: none',
    ].join('\n');
    expect(reported(main, { 'codecs.ista': codecs }).codes).toEqual([]);
  });
});

describe('a codec declared with another result', () => {
  it('is no codec, and says what it gives', () => {
    const main = [
      "import Encodable from '/std/json'",
      'struct Point { x: Int }',
      'fn toJson(self: Point) -> Point: self',
      'fn writes<T: Encodable>(of: T? = none) -> Int: 1',
      'fn main() -> Int: writes<Point>()',
    ].join('\n');
    const [unmet, ...rest] = diagnosedAt(
      stdProgramOf({ 'main.ista': main }),
      'main.ista',
    ).diagnostics;
    expect([unmet?.code, rest]).toEqual([checkerDiagnostics.notConforming.code, []]);
    expect(unmet?.message).toContain("'toJson' giving Json, where the one declared gives Point");
  });
});

describe('a union crossing as JSON', () => {
  it('says which unions cross', () => {
    const main = [
      "import Encodable from '/std/json'",
      'fn writes<T: Encodable>(of: T? = none) -> Int: 1',
      'fn main() -> Int: writes<Int | String>()',
    ].join('\n');
    const [unmet] = diagnosedAt(stdProgramOf({ 'main.ista': main }), 'main.ista').diagnostics;
    expect(unmet?.message).toBe(
      "Int | String doesn't satisfy Encodable: it needs a JSON form, which a union has only as an optional or as literals.",
    );
  });
});

describe('a derived codec holding a type that fails (B133)', () => {
  /** `A` derives no codec, failing at `u` after `b` reaches it again through `B`. */
  const failing = [
    "import Encodable from '/std/json'",
    'struct A { b: B, u: Int | String }',
    'struct B { a: A? }',
    'fn writes<T: Encodable>(of: T? = none) -> Int: 1',
  ];
  const unmet = checkerDiagnostics.notConforming.code;

  it.each([
    ['A, then B', 'writes<A>() + writes<B>()'],
    ['B, then A', 'writes<B>() + writes<A>()'],
  ])('fails for both, whichever is asked first: %s', (_order, calls) => {
    expect(reported([...failing, `fn main() -> Int: ${calls}`].join('\n')).codes).toEqual([
      unmet,
      unmet,
    ]);
  });

  it('fails for what holds it after a silent probe of it', () => {
    const probed = [...failing, 'type Probe = A | any(Encodable)', 'fn main() -> Int: writes<B>()'];
    expect(reported(probed.join('\n')).codes).toEqual([unmet]);
  });
});

describe('a derived codec holding a field the expansion rule cuts', () => {
  it('reports only the cut, its field reading as the error type', () => {
    const text = [
      "import * as json from '/std/json'",
      'struct B<T> { a: A<(T,)>? }',
      'struct A<U> { b: B<U>? }',
      'fn main() -> String: json.stringify(B<Int>{a: none})',
    ].join('\n');
    expect(reported(text).codes).toEqual([checkerDiagnostics.expandingType.code]);
  });
});

describe('Json inferred for a type parameter', () => {
  // Inference binds a variable to the recursive alias as written, whose static functions are the
  // codecs, never to the union it unfolds to (§4.6, §17.4).
  it.each([
    ['a value of it', 'fn need<T: Decodable>(x: T) -> T: x\nfn f(j: Json) -> Json: need(j)'],
    [
      'what parse gives',
      "import * as json from '/std/json'\nfn f(s: String) -> Result<Json>: json.parse(s)",
    ],
    [
      "a job's result",
      [
        "import * as runtime from '/std/runtime'",
        'extern live async fn fetch() -> Json',
        'ista async fn f() -> Json:',
        '  const r = await runtime.delegate fetch()',
        '  r',
      ].join('\n'),
    ],
  ])('decodes %s', (_, source) => {
    expect(reported(`${declarations}\n${source}`).codes).toEqual([]);
  });
});

describe('a mapped struct type whose keys a type parameter gives', () => {
  // It crosses where every field it may have does (§5.2, §17.4), its codecs derived for the
  // anonymous struct each instantiation makes it.
  const nodes = [
    "import * as json from '/std/json'",
    'trait Node:',
    '  type Seen: Inert & Encodable & Decodable',
    'struct Field<T: Inert & Encodable & Decodable>:',
    '  v: T',
    '  type Seen = T?',
    'struct Group<M: { [_]: Node }>:',
    '  m: M',
    '  type Seen = { [F in keyof(M)]: M[F].Seen }',
    'fn read<M: { [_]: Node }>(j: Json) -> Result<Group<M>.Seen>: json.decode<Group<M>.Seen>(j)',
    'fn write<M: { [_]: Node }>(s: Group<M>.Seen) -> Json: json.encode(s)',
    'struct Model { a: Field<Int>, b: Field<String> }',
  ].join('\n');

  it('crosses where each field it may have does, written and read at an instantiation', async () => {
    const body = [
      'match json.parse<Json>(`{"a": 3, "b": null}`):',
      '  case Ok(j):',
      '    match read<Model>(j):',
      '      case Ok(seen): json.stringify(write<Model>(seen))',
      '      case Err(e): e.message',
      '  case Err(e): e.message',
    ].join('\n');
    expect(await mainGives('String', body, `${declarations}\n${nodes}`)).toBe('{"a":3,"b":null}');
  });

  it('is refused where a field it may have crosses not', () => {
    const source = [
      'trait Loose:',
      '  type Seen: Inert & Sendable',
      'fn read<M: { [_]: Loose }>(j: Json) -> Int:',
      '  _ = json.decode<{ [F in keyof(M)]: M[F].Seen }>(j)',
      '  0',
    ].join('\n');
    expect(reported(`${declarations}\nimport * as json from '/std/json'\n${source}`).codes).toEqual(
      [checkerDiagnostics.notConforming.code],
    );
  });
});
describe('a struct computed over a type parameter keys, crossing as JSON', () => {
  const nodes = [
    "import * as json, Json, Encodable, Decodable from '/std/json'",
    'trait Node:',
    '  type Seen: Inert & Encodable & Decodable',
    'struct Field<T: Inert & Encodable & Decodable>:',
    '  v: T',
    '  type Seen = T?',
    'struct Group<M: { [_]: Node }>:',
    '  m: M',
    '  type Seen = { [F in keyof(M)]: M[F].Seen }',
    'fn read<M: { [_]: Node }>(j: Json) -> Result<Group<M>.Seen>: json.decode<Group<M>.Seen>(j)',
    'fn write<M: { [_]: Node }>(s: Group<M>.Seen) -> Json: json.encode(s)',
    'struct Model { a: Field<Int>, b: Field<String?> }',
  ].join('\n');

  it('decodes and encodes at an instantiation, an optional entry included', async () => {
    const body = [
      'match json.parse<Json>(`{"a": 3, "b": null}`):',
      '  case Ok(j):',
      '    match read<Model>(j):',
      '      case Ok(seen): json.stringify(write<Model>(seen))',
      '      case Err(e): e.message',
      '  case Err(e): e.message',
    ].join('\n');
    expect(await mainGives('String', body, nodes)).toBe('{"a":3,"b":null}');
  });

  it('refuses an entry whose type lacks a codec', () => {
    const source = [
      "import * as json from '/std/json'",
      "import Json from '/std/json'",
      'trait Loose:',
      '  type Seen: Inert & Sendable',
      'fn read<M: { [_]: Loose }>(j: Json) -> Int:',
      '  _ = json.decode<{ [F in keyof(M)]: M[F].Seen }>(j)',
      '  0',
      'fn write<M: { [_]: Loose }>(s: { [F in keyof(M)]: M[F].Seen }) -> Json: json.encode(s)',
    ].join('\n');
    expect(reported(source).codes).toEqual([
      checkerDiagnostics.notConforming.code,
      checkerDiagnostics.notConforming.code,
    ]);
  });
});
