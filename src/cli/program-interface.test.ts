/**
 * `ista build --interface` writes, beside the module, what a host reads of the program as data
 * (proposal 26 §7): its starts with their signatures, schemas and reach, the host externs the module
 * holds, the packages, the schemas of named types, and each `--const` constant's value as §17.4
 * JSON with every function written as its start key and each part's location.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../compiler/binder/bind.test-kit.ts';
import { compileProgram } from '../compiler/compile.ts';
import { idOf } from '../compiler/program/program.test-kit.ts';
import { decodeJson } from '../definition/formats/codec.ts';
import { interfaceFormat } from '../definition/formats/interface.ts';
import { keyedTablesOf } from '../definition/tables/run-tables.ts';
import { compareOrdered } from '../foundation/language/values/order.ts';
import { tempProject as project } from '../project/project.test-kit.ts';
import { realTime } from '../runtime/clock.ts';
import { startLive } from '../runtime/program.ts';
import { compiledInProcess } from '../runtime/run/compiled/in-process.ts';
import { stdNatives } from '../stdlib/natives.ts';
import { ista } from './cli.test-kit.ts';
import { built } from './program-interface.test-kit.ts';
import { programInterface } from './program-interface.ts';

const wiring = `import Duration from '/std/time'

extern fn store(key: String, amount: Int) -> Int
extern approver: Role

struct Role:
  name: String

struct Form:
  title: String
  timeout: Duration?
  run: fn(Int) -> Int

struct App:
  forms: Map<String, Form>
  first: Form

fn approve(amount: Int) -> Int: store("approved", amount)
fn reject(amount: Int) -> Int: amount

const app = App:
  forms:
    "approve": Form{title: "Approve", timeout: 48h, run: approve}
    "reject": Form{title: "Reject", timeout: none, run: reject}
  first: Form{title: "First", timeout: none, run: approve}
`;

describe('ista build --interface', () => {
  it("exports a constant's value with its functions as start keys", async () => {
    const written = await built({ 'main.ista': wiring }, '--start', 'reject', '--const', 'app');
    expect(written).toMatchObject({
      constants: {
        '/pkg/main.app': {
          value: {
            first: { run: '/pkg/main.approve(Int)', timeout: null, title: 'First' },
            forms: {
              approve: { run: '/pkg/main.approve(Int)', timeout: 'PT48H', title: 'Approve' },
              reject: { run: '/pkg/main.reject(Int)', timeout: null, title: 'Reject' },
            },
          },
        },
      },
    });
  });
});

const hosted = `struct Title { text: String }

struct Role { title: String }

struct Table<R> { _key: String }

struct Balance:
  person: String
  days: Int

@Title{"Approver"}
extern approver: Role
extern balances: Table<Balance>
extern fn store(key: String, amount: Int) -> Int
extern fn unused() -> Int

fn reject(amount: Int) -> Int: amount
fn approve(amount: Int) -> Int: store(approver.title, amount)
fn rows() -> Table<Balance>: balances

@Title{"The wiring"}
const forms = [approve, reject]
`;

/** The annotations' type, structured as every type in an interface is. */
const title = { kind: 'named', name: '/pkg/main.Title', arguments: [] };

describe('what an interface tells a host', () => {
  it('lists each start with its signature and the host externs it may call', async () => {
    const written = await built({ 'main.ista': hosted }, '--start', 'approve', '--start', 'reject');
    expect(written).toMatchObject({
      packages: {},
      starts: [
        { key: '/pkg/main.reject(Int)', calls: [] },
        {
          key: '/pkg/main.approve(Int)',
          mark: null,
          async: false,
          parameters: [{ name: 'amount', type: { kind: 'primitive', name: 'Int' } }],
          result: { schema: { type: 'integer' } },
          location: '/pkg/main:18:4',
          calls: ['/pkg/main.approver', '/pkg/main.store(String, Int)'],
        },
      ],
    });
  });

  it('lists a function a start only names under none of its calls', async () => {
    const written = await built({ 'main.ista': named }, '--start', 'view', '--start', 'submit');
    expect(callsOf(written)).toEqual({
      '/pkg/main.view()': [],
      '/pkg/main.submit(Int)': ['/pkg/main.record(Int)'],
    });
  });

  it('lists what a function value another start stored runs under the start calling it', async () => {
    const written = await built({ 'main.ista': stored }, '--start', 'register', '--start', 'fire');
    expect(callsOf(written)).toEqual({
      '/pkg/main.register()': [],
      '/pkg/main.fire(Int)': ['/pkg/main.record(Int)'],
    });
  });

  it("lists a delegated job's calls under the start delegating it alone", async () => {
    const written = await built({ 'main.ista': delegating }, '--start', 'queue', '--start', 'pure');
    expect(callsOf(written)).toEqual({
      '/pkg/main.queue()': ['/pkg/main.notify(Int)'],
      '/pkg/main.pure(Int)': [],
    });
  });

  it("lists a capture's disposer under a start letting go of a function value", async () => {
    const written = await built(
      { 'main.ista': releasing },
      '--start',
      'register',
      '--start',
      'clear',
    );
    expect(callsOf(written)).toMatchObject({ '/pkg/main.clear()': ['/pkg/main.release(Int)'] });
  });

  it("lists the host externs the module holds, with their annotations and types' schemas", async () => {
    const written = await built({ 'main.ista': hosted }, '--start', 'approve', '--start', 'rows');
    if (!('externs' in written)) {
      throw new Error(written.err);
    }
    expect(written.externs.map(({ key }) => key).sort()).toEqual([
      '/pkg/main.approver',
      '/pkg/main.balances',
      '/pkg/main.store(String, Int)',
    ]);
    expect(written.externs.find(({ key }) => key === '/pkg/main.approver')).toMatchObject({
      kind: 'constant',
      annotations: [{ type: title, value: { text: 'Approver' } }],
      result: { schema: { $ref: '#/$defs/~1pkg~1main.Role' } },
    });
    const balance = {
      type: 'object',
      properties: { days: { type: 'integer' }, person: { type: 'string' } },
      required: ['days', 'person'],
    };
    expect(written.types).toMatchObject({
      read: { '/pkg/main.Balance': balance },
      write: { '/pkg/main.Balance': balance },
    });
  });

  it("exports a constant's annotations, and where each part of its value is written", async () => {
    const written = await built({ 'main.ista': hosted }, '--start', 'rows', '--const', 'forms');
    expect(written).toMatchObject({
      constants: {
        '/pkg/main.forms': {
          value: ['/pkg/main.approve(Int)', '/pkg/main.reject(Int)'],
          annotations: [{ type: title, value: { text: 'The wiring' } }],
          locations: { '': '/pkg/main:22:15', '/0': '/pkg/main:22:16', '/1': '/pkg/main:22:25' },
        },
      },
    });
  });

  it("builds, with --const alone, exactly its constants' functions as starts, with no main", async () => {
    const written = await built({ 'main.ista': hosted }, '--const', 'forms');
    if (!('starts' in written)) {
      throw new Error(written.err);
    }
    expect(written.starts.map(({ key }) => key).sort()).toEqual([
      '/pkg/main.approve(Int)',
      '/pkg/main.reject(Int)',
    ]);
  });

  it('refuses a function in an exported constant that no host may start, where it is written', async () => {
    const files = {
      'main.ista':
        'struct Form { run: fn(Int) -> Int }\nconst form = Form{run: fn(n): n + 1}\nfn other() -> Int: 0\n',
    };
    expect(await built(files, '--start', 'other', '--const', 'form')).toEqual({
      code: 1,
      err: 'ista: /pkg/main:2:24: a function in an exported constant needs a start key: name a top-level function a host may start.\n',
    });
  });

  it('refuses a --const naming no constant, and one without --interface', async () => {
    const root = project({ 'main.ista': 'fn other() -> Int: 0\n' });
    const out = join(root, 'out.mjs');
    expect(await ista(root, 'build', 'main.ista', '--out', out, '--const', 'x')).toMatchObject({
      code: 1,
      err: 'ista: --const exports a constant into --interface, which is missing.\n',
    });
    const unnamed = await built(
      { 'main.ista': 'fn other() -> Int: 0\n' },
      '--start',
      'other',
      '--const',
      'nothing',
    );
    expect(unnamed).toEqual({
      code: 1,
      err: "ista: main.ista has no top-level constant named 'nothing'.\n",
    });
  });
});

describe('the text an interface is written as', () => {
  const files = {
    'main.ista': `struct Zeta { z: Int, a: Int }
struct Alpha { name: String, key: String }
struct Pair { second: Zeta, first: Alpha }

fn pair(value: Pair) -> Pair: value
`,
  };

  it('is canonical whatever order the compiler walked its types and fields in', async () => {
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
      'pair',
    );
    expect(run.err).toBe('');
    const text = readFileSync(join(root, 'interface.json'), 'utf8');
    expect(interfaceFormat.write(interfaceFormat.read(text))).toBe(text);
    // Types are met as `Pair`, `Zeta`, `Alpha`; the file lists them sorted, as every object is.
    const types = Object.keys(interfaceFormat.read(text).types.write);
    expect(types).toEqual([...types].sort(compareOrdered));
    expect(types).toHaveLength(3);
    expect(text).toContain('"required":["a","z"]');
  });
});

describe("a constant's value is its codecs' JSON, to the last digit and tag", () => {
  const files = {
    'main.ista': `import JsonBigInt from '/std/json'

struct Plain:
  count: Int
  big: Int @JsonBigInt

struct Wired:
  count: Int
  big: Int @JsonBigInt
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

const rich = (value: string) => `import Duration from '/std/time'
import JsonBigInt, JsonName from '/std/json'

enum Shape { Circle(radius: Int), Box(width: Int, height: Int), Empty }

struct Inner:
  label: String @JsonName{"name"}
  big: Int @JsonBigInt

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
  it('writes, to the last digit and tag, what its codec writes', async () => {
    await fc.assert(
      fc.asyncProperty(richSource, async (value) => {
        const program = stdProgramOf({ main: rich(value) });
        const compilation = compileProgram(program, idOf('main'), ['echoValue'], {
          constants: ['value'],
        });
        if (compilation.kind !== 'compiled' || compilation.described === undefined) {
          throw new Error(`main doesn't compile: ${compilation.kind}`);
        }
        const outcome = await programInterface(compilation.described);
        const { definition } = compilation;
        const { end } = await startLive(
          keyedTablesOf({ definition }),
          { natives: stdNatives, clock: realTime, seed: new Uint8Array(32) },
          { key: '/pkg/main.echoValue()' },
          { code: compiledInProcess(definition) },
        );
        const exported =
          outcome.kind === 'written' ? outcome.value.constants['/pkg/main.value']?.value : outcome;
        expect(exported).toEqual(decodeJson(end.kind === 'finished' ? end.text : 'null'));
      }),
      { numRuns: 6 },
    );
  });
});

/** Each start's calls in `written`, by its key. */
function callsOf(written: Awaited<ReturnType<typeof built>>): Record<string, string[]> {
  if (!('starts' in written)) {
    throw new Error(written.err);
  }
  return Object.fromEntries(written.starts.map(({ key, calls }) => [key, calls]));
}

/** A start naming a function that calls an extern, which it never calls (proposal 28, §5). */
const named = `import * as runtime from '/std/runtime'

extern fn record(x: Int) -> Int

ista fn submit(x: Int) -> Int: record(x)
ista fn view() -> String?: runtime.keyOf(submit)
`;

/** One start storing a function value in context state, another calling what it holds. */
const stored = `extern fn record(x: Int) -> Int

fn submit(x: Int) -> Int: record(x)
fn pure(x: Int) -> Int: x
ista const handler = new Shared<sendable fn(Int) -> Int>{value: pure}
ista fn register(): handler->value = submit
ista fn fire(x: Int) -> Int: handler->value(x)
`;

/** A start letting go of a function value another start stored, whose capture's disposer calls an extern. */
const releasing = `extern fn release(x: Int)

shared struct Res { n: Int }
fn dispose(self: Res): release(self->n)

fn pure(x: Int) -> Int: x
ista const handler = new Shared<fn(Int) -> Int>{value: pure}
ista fn register():
  const r = new Res{n: 1}
  handler->value = fn(x: Int) -> Int: x + r->n
ista fn clear(): handler->value = pure
`;

/** A start delegating a job that calls a host's extern, and one beside it delegating none. */
const delegating = `import * as runtime from '/std/runtime'

extern live fn notify(x: Int) -> Int

ista async fn queue() -> Int: await runtime.delegate(live async fn() -> Int: notify(1))
ista fn pure(x: Int) -> Int: x
`;
