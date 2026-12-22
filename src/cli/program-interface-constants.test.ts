/**
 * Each `--const` constant an interface exports (proposal 26 §7, proposal 28 §6): its value as
 * §17.4 JSON, every function in it written as its start key, with its type and the schema of its
 * JSON as written, whose named types in `types.write` give every part's type.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../compiler/binder/bind.test-kit.ts';
import { compileProgram } from '../compiler/compile.ts';
import { idOf } from '../compiler/program/program.test-kit.ts';
import { decodeJson } from '../definition/formats/codec.ts';
import { keyedTablesOf } from '../definition/run/program-identity.ts';
import { tempProject as project } from '../project/project.test-kit.ts';
import { realTime } from '../runtime/clock.ts';
import { testSideRunner } from '../runtime/host/side-program.test-kit.ts';
import { startLive } from '../runtime/program.ts';
import { compiledInProcess } from '../runtime/run/compiled/in-process.ts';
import { stdNatives } from '../stdlib/natives.ts';
import { ista } from './cli.test-kit.ts';
import { validator } from './json-schema-arbitrary.test-kit.ts';
import { built } from './program-interface.test-kit.ts';
import { programInterface } from './program-interface.ts';

const pages = `struct Home { left: Int }

struct Page<V> { title: String, view: V }

fn other() -> Int: 0

const home = Page{title: "Home", view: Home{left: 0}}
const opt: Page<Home?> = Page{title: "Opt", view: Home{left: 1}}
`;

/** `name` as a schema's reference to it in `types`. */
const ref = (name: string) => ({ $ref: `#/$defs/${name.replaceAll('/', '~1')}` });

const home = { kind: 'named', name: '/pkg/main.Home', arguments: [] };

describe("an exported constant's type", () => {
  it("is its root's, whose schema's named types give every part's", async () => {
    const written = await built({ 'main.ista': pages }, '--start', 'other', '--const', 'home');
    if (!('constants' in written)) {
      throw new Error(written.err);
    }
    const constant = written.constants['/pkg/main.home'];
    expect(constant).toMatchObject({
      type: { kind: 'named', name: '/pkg/main.Page', arguments: [home] },
      schema: ref('/pkg/main.Page</pkg/main.Home>'),
      value: { title: 'Home', view: { left: 0 } },
    });
    expect(written.types.write).toMatchObject({
      '/pkg/main.Page</pkg/main.Home>': { properties: { view: ref('/pkg/main.Home') } },
      '/pkg/main.Home': { properties: { left: { type: 'integer' } } },
    });
    const meets = validator(constant?.schema ?? null, written.types.write);
    expect(meets(constant?.value)).toBe(true);
    expect(meets({ title: 'Home', view: { left: 'x' } })).toBe(false);
  });

  it('is its declared one, an optional part among them', async () => {
    const written = await built({ 'main.ista': pages }, '--start', 'other', '--const', 'opt');
    expect(written).toMatchObject({
      constants: {
        '/pkg/main.opt': {
          type: {
            name: '/pkg/main.Page',
            arguments: [{ kind: 'named', name: '/std/prelude.Optional', arguments: [home] }],
          },
          value: { title: 'Opt', view: { left: 1 } },
        },
      },
    });
  });

  it("is what a call computed, a generic function's included (§5.1)", async () => {
    const main = `${pages}\nfn paged<V>(title: String, view: V) -> Page<V>: Page{title, view}\nconst called = paged("Called", Home{left: 2})\n`;
    const written = await built({ 'main.ista': main }, '--start', 'other', '--const', 'called');
    expect(written).toMatchObject({
      constants: {
        '/pkg/main.called': {
          type: { kind: 'named', name: '/pkg/main.Page', arguments: [home] },
          value: { title: 'Called', view: { left: 2 } },
        },
      },
    });
  });

  it("writes a function's schema as the start key it is written as", async () => {
    const files = {
      'main.ista':
        'struct Form { run: fn(Int) -> Int }\nfn step(n: Int) -> Int: n\nconst form = Form{run: step}\n',
    };
    const written = await built(files, '--const', 'form');
    expect(written).toMatchObject({
      constants: { '/pkg/main.form': { schema: ref('/pkg/main.Form') } },
      types: { write: { '/pkg/main.Form': { properties: { run: { type: 'string' } } } } },
    });
  });
});

describe('a union in an exported constant', () => {
  const page = (view: string) => `struct Home { left: Int }
struct Away { left: Int }
struct Page { title: String, view: ${view} }
fn other() -> Int: 0
const home = Page{title: "Home", view: Away{left: 0}}
`;

  it('is refused where it is written, when no codec could tell its members apart', async () => {
    expect(
      await built({ 'main.ista': page('Home | Away') }, '--start', 'other', '--const', 'home'),
    ).toEqual({
      code: 1,
      err: 'ista: /pkg/main:5:40: this part needs a JSON form, which a union has only as an optional or as literals.\n',
    });
  });

  it('is written as its member when it is an optional', async () => {
    const written = await built(
      { 'main.ista': page('Away?') },
      '--start',
      'other',
      '--const',
      'home',
    );
    expect(written).toMatchObject({
      constants: { '/pkg/main.home': { value: { title: 'Home', view: { left: 0 } } } },
    });
  });
});

describe('a union no codec writes, wherever the walk reaches it', () => {
  const members = 'struct Home { left: Int }\nstruct Away { left: Int }\nfn other() -> Int: 0\n';
  const refused =
    'this part needs a JSON form, which a union has only as an optional or as literals';

  it.each([
    ['a root', 'const c: Home | Away = Away{left: 1}'],
    ['an optional of one', 'const c: (Home | Away)? = Away{left: 1}'],
    ['an array element', 'const c: Array<Home | Away> = [Home{left: 1}]'],
    ['a map value', 'const c: Map<String, Home | Away> = ["a": Home{left: 1}]'],
    ['a tuple part', 'const c: (Int, Home | Away) = (1, Home{left: 1})'],
    ['a literal and a type', 'const c: "a" | Int = 3'],
    ['an annotation part', 'struct Tag { v: Home | Away }\n@Tag{v: Home{left: 1}}\nconst c = 1'],
  ])('is refused as %s', async (_, constant) => {
    const written = await built(
      { 'main.ista': `${members}${constant}\n` },
      '--start',
      'other',
      '--const',
      'c',
    );
    expect(written).toMatchObject({ code: 1, err: expect.stringContaining(refused) });
  });

  it('is written when it is literals, with or without an optional', async () => {
    const written = await built(
      { 'main.ista': `${members}const c: ("a" | "b")? = "a"\n` },
      '--start',
      'other',
      '--const',
      'c',
    );
    expect(written).toMatchObject({
      constants: {
        '/pkg/main.c': {
          schema: { anyOf: [{ enum: ['a', 'b'] }, { type: 'null' }] },
          value: 'a',
        },
      },
    });
  });
});

describe("a constant's value is its codecs' JSON, to the last digit and tag", () => {
  const files = {
    'main.ista': `from '/std/json' import JsonBigInt

struct Plain:
  count: Int

  @JsonBigInt
  big: Int

struct Wired:
  count: Int

  @JsonBigInt
  big: Int
  run: fn(Int) -> Int

fn other() -> Int: 0
fn step(n: Int) -> Int: n

const plain = Plain{count: 9007199254740993, big: 9007199254740993}
const wired = Wired{count: 9007199254740993, big: 9007199254740993, run: step}
`,
  };

  /** The text `--interface` wrote for `--const name`, whose JSON `value` is its last property. */
  async function writtenText(name: string): Promise<string> {
    const root = project(files);
    const run = await ista(
      root,
      'build',
      'main.ista',
      '--out',
      join(root, 'out.mjs'),
      '--interface',
      join(root, 'interface.json'),
      '--start',
      'other',
      '--const',
      name,
    );
    if (run.err !== '') {
      throw new Error(run.err);
    }
    return readFileSync(join(root, 'interface.json'), 'utf8');
  }

  it('keeps an Int wider than a double exactly', async () => {
    expect(await writtenText('plain')).toContain('"count":9007199254740993');
  });

  it('keeps an Int wider than a double exactly beside a function', async () => {
    expect(await writtenText('wired')).toContain('"count":9007199254740993');
  });

  it('writes a @JsonBigInt field as its digits, beside a function as without one', async () => {
    expect(await writtenText('plain')).toContain('"big":"9007199254740993"');
    expect(await writtenText('wired')).toContain('"big":"9007199254740993"');
  });
});

/** A short string of letters and spaces, which an Istalang string literal writes as it is. */
const shortText = /^[a-z ]{0,6}$/u;

/** A value of `Rich`, below, as Istalang source. */
const richSource: fc.Arbitrary<string> = (() => {
  const int = fc.oneof(
    fc.bigInt({ min: -1000n, max: 1000n }),
    fc.bigInt({ min: 2n ** 53n, max: 2n ** 60n }),
  );
  const text = fc.stringMatching(shortText).map((value) => `"${value}"`);
  const shape = fc.oneof(
    int.map((radius) => `Shape.Circle(radius: ${radius})`),
    fc.tuple(int, int).map(([width, height]) => `Shape.Box(width: ${width}, height: ${height})`),
    fc.constant('Shape.Empty'),
  );
  const list = (items: fc.Arbitrary<string>) =>
    fc.array(items, { maxLength: 3 }).map((each) => `[${each.join(', ')}]`);
  const map = (keys: fc.Arbitrary<string>, values: fc.Arbitrary<string>) =>
    fc
      .uniqueArray(fc.tuple(keys, values), { maxLength: 3, selector: ([key]) => key })
      .map((entries) =>
        entries.length === 0 ? '[:]' : `[${entries.map(([k, v]) => `${k}: ${v}`).join(', ')}]`,
      );
  return fc
    .record({
      count: int,
      ratio: fc.integer({ min: -800, max: 800 }).map((eighths) => (eighths / 8).toFixed(3)),
      flag: fc.boolean().map(String),
      maybe: fc
        .option(int, { nil: undefined })
        .map((value) => (value === undefined ? 'none' : String(value))),
      tags: list(text),
      scores: map(text, int.map(String)),
      ids: map(int.map(String), text),
      pair: fc.tuple(int, shape).map(([first, second]) => `(${first}, ${second})`),
      level: fc.constantFrom('"low"', '"high"'),
      wait: fc.integer({ min: 0, max: 100_000 }).map((seconds) => `${seconds}s`),
      inner: fc.tuple(text, int).map(([label, big]) => `Inner{label: ${label}, big: ${big}}`),
      shapes: list(fc.oneof(shape, fc.constant('none'))),
    })
    .map(
      (fields) =>
        `Rich{${Object.entries(fields)
          .map(([name, value]) => `${name}: ${value}`)
          .join(', ')}}`,
    );
})();

const rich = (value: string) => `from '/std/time' import Duration
from '/std/json' import JsonBigInt, JsonName

enum Shape { Circle(radius: Int), Box(width: Int, height: Int), Empty }

struct Inner:
  @JsonName{"name"}
  label: String

  @JsonBigInt
  big: Int

struct Rich:
  count: Int
  ratio: Float
  flag: Bool
  maybe: Int?
  tags: Array<String>
  scores: Map<String, Int>
  ids: Map<Int, String>
  pair: (Int, Shape)
  level: "low" | "high"
  wait: Duration
  inner: Inner
  shapes: Array<Shape?>

const value = ${value}

fn echoValue() -> Rich: value
`;

describe("an exported constant's walk", () => {
  it('writes, to the last digit and tag, what its codec writes, which its schema admits', async () => {
    await fc.assert(
      fc.asyncProperty(richSource, async (value) => {
        const program = stdProgramOf({ main: rich(value) });
        const compilation = compileProgram(program, idOf('main'), {
          starts: ['echoValue'],
          describe: { constants: ['value'] },
        });
        if (compilation.kind !== 'compiled' || compilation.described === undefined) {
          throw new Error(`main doesn't compile: ${compilation.kind}`);
        }
        const outcome = programInterface(compilation.described, testSideRunner);
        const { definition } = compilation;
        const { end } = await startLive(
          keyedTablesOf({ definition }),
          { natives: stdNatives, clock: realTime, seed: new Uint8Array(32) },
          { key: '/pkg/main.echoValue()' },
          { code: compiledInProcess(definition) },
        );
        if (outcome.kind !== 'written') {
          throw new Error(JSON.stringify(outcome.problems));
        }
        const exported = outcome.value.constants['/pkg/main.value'];
        expect(exported?.value).toEqual(
          decodeJson(end.kind === 'finished' ? (end.encoded?.text ?? 'null') : 'null'),
        );
        const meets = validator(exported?.schema ?? null, outcome.value.types.write);
        expect(meets(exported?.value)).toBe(true);
      }),
      { numRuns: 6 },
    );
  });
});

describe('a part an `any` type holds', () => {
  const trees = `trait Component<E> { fn render(self: Self) -> String }
enum Did { Done }
struct Stat { label: String }
struct Respond<E> { label: String, did: E }
struct Card<E> { title: String, children: Array<any(Component<E>)> = [] }
fn render(self: Stat) -> String: self.label
fn render<E>(self: Respond<E>) -> String: self.label
fn other() -> Int: 0
const home = Card<Did>{title: "Home", children: [Stat{label: "Days"}, Respond<Did>{label: "Go", did: Did.Done}]}
`;

  it('is written as its held type writes it, that type beside it by its pointer', async () => {
    const written = await built({ 'main.ista': trees }, '--start', 'other', '--const', 'home');
    if (!('constants' in written)) {
      throw new Error(written.err);
    }
    const constant = written.constants['/pkg/main.home'];
    if (constant === undefined) {
      throw new Error('home is exported');
    }
    const did = { kind: 'named', name: '/pkg/main.Did', arguments: [] };
    expect(constant).toMatchObject({
      value: {
        title: 'Home',
        children: [{ label: 'Days' }, { label: 'Go', did: { _type: 'Done' } }],
      },
      held: {
        '/children/0': {
          type: { kind: 'named', name: '/pkg/main.Stat', arguments: [] },
          schema: ref('/pkg/main.Stat'),
        },
        '/children/1': {
          type: { kind: 'named', name: '/pkg/main.Respond', arguments: [did] },
          schema: ref('/pkg/main.Respond</pkg/main.Did>'),
        },
      },
    });
    expect(Object.keys(constant.held)).toHaveLength(2);
    const { write } = written.types;
    expect(write['/pkg/main.Card</pkg/main.Did>']).toMatchObject({
      properties: { children: { type: 'array', items: {} } },
    });
    expect(validator(constant.schema, write)(constant.value)).toBe(true);
    const { children } = constant.value as { children: unknown[] };
    for (const [pointer, part] of Object.entries(constant.held)) {
      const value = children[Number(pointer.split('/').at(-1))];
      expect(validator(part.schema, write)(value)).toBe(true);
    }
  });

  const shows = `trait Shows { fn show(self: Self) -> String }
trait Named { fn name(self: Self) -> String }
struct Stat { label: String }
struct Note { text: String }
fn show(self: Stat) -> String: self.label
fn show(self: Note) -> String: self.text
fn name(self: Stat) -> String: self.label
fn other() -> Int: 0
`;
  const stat = { kind: 'named', name: '/pkg/main.Stat', arguments: [] };
  const note = { kind: 'named', name: '/pkg/main.Note', arguments: [] };

  it.each([
    [
      'an `any` value',
      'const both: any(Shows & Named) = Stat{label: "a"}\nconst c: any(Shows) = both',
      { '': stat },
    ],
    [
      "a union's value",
      'const u: Stat | Note = Note{text: "a"}\nconst c: any(Shows) = u',
      { '': note },
    ],
    [
      'items converted part by part',
      'const xs: Array<any(Shows & Named)> = [Stat{label: "a"}]\nconst c: Array<any(Shows)> = xs',
      { '/0': stat },
    ],
    ['a literal', 'const c: any(Stringable) = "x"', { '': { kind: 'primitive', name: 'String' } }],
    [
      'a type spelled with a difference',
      'struct Pair<T> { v: T }\nfn show<T>(self: Pair<T>) -> String: "p"\nconst c: any(Shows) = Pair<Int - 0>{v: 1}',
      {
        '': {
          kind: 'named',
          name: '/pkg/main.Pair',
          arguments: [
            {
              kind: 'difference',
              of: { kind: 'primitive', name: 'Int' },
              minus: { kind: 'literal', text: '0' },
            },
          ],
        },
      },
    ],
  ])('is held as the run holds it, from %s', async (_, constant, held) => {
    const written = await built(
      { 'main.ista': `${shows}${constant}\n` },
      '--start',
      'other',
      '--const',
      'c',
    );
    if (!('constants' in written)) {
      throw new Error(written.err);
    }
    const types = Object.entries(written.constants['/pkg/main.c']?.held ?? {}).map(
      ([pointer, part]) => [pointer, part.type],
    );
    expect(Object.fromEntries(types)).toEqual(held);
  });

  it('is refused where a part of it no codec writes is written', async () => {
    const source = `${shows}struct Home { left: Int }
struct Away { left: Int }
struct Mixed { view: Home | Away }
fn show(self: Mixed) -> String: "m"
const c: any(Shows) = Mixed{view: Home{left: 1}}
`;
    expect(await built({ 'main.ista': source }, '--start', 'other', '--const', 'c')).toMatchObject({
      code: 1,
      err: expect.stringContaining('this part needs a JSON form'),
    });
  });
});
