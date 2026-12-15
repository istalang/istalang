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
import { z } from 'zod';
import { stdProgramOf } from '../compiler/binder/bind.test-kit.ts';
import { compileDescribed } from '../compiler/compile.ts';
import { idOf } from '../compiler/program/program.test-kit.ts';
import {
  interfaceFormat,
  type JsonSchema,
  type ProgramInterface,
} from '../definition/formats/interface.ts';
import { keyedTablesOf } from '../definition/tables/run-tables.ts';
import { compareOrdered } from '../foundation/language/values/order.ts';
import { tempProject as project } from '../project/project.test-kit.ts';
import { realTime } from '../runtime/clock.ts';
import { startLive } from '../runtime/program.ts';
import { Refusal } from '../runtime/refusal.ts';
import { compiledInProcess } from '../runtime/run/compiled/in-process.ts';
import { stdNatives } from '../stdlib/natives.ts';
import { ista } from './cli.test-kit.ts';
import { admitted } from './json-schema-arbitrary.test-kit.ts';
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

/** The interface `ista build` writes for `files`' `main.ista` with `args`, or its run. */
async function built(
  files: Readonly<Record<string, string>>,
  ...args: string[]
): Promise<ProgramInterface | { readonly code: number | null; readonly err: string }> {
  const root = project(files);
  const run = await ista(
    root,
    'build',
    'main.ista',
    '--out',
    join(root, 'out.mjs'),
    '--interface',
    join(root, 'interface.json'),
    ...args,
  );
  return run.code === 0
    ? interfaceFormat.read(readFileSync(join(root, 'interface.json'), 'utf8'))
    : { code: run.code, err: run.err };
}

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

describe('what an interface tells a host', () => {
  it('lists each start with its signature and the host externs it reaches', async () => {
    const written = await built({ 'main.ista': hosted }, '--start', 'approve', '--start', 'reject');
    expect(written).toMatchObject({
      packages: {},
      starts: [
        { key: '/pkg/main.reject(Int)', reaches: [] },
        {
          key: '/pkg/main.approve(Int)',
          runs: 'run',
          mark: null,
          async: false,
          parameters: [{ name: 'amount', type: { kind: 'primitive', name: 'Int' } }],
          result: { schema: { type: 'integer' } },
          location: '/pkg/main:18:4',
          reaches: ['/pkg/main.approver', '/pkg/main.store(String, Int)'],
        },
      ],
    });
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
      annotations: [{ type: '/pkg/main.Title', value: { text: 'Approver' } }],
      result: { schema: { $ref: '#/$defs/~1pkg~1main.Role' } },
    });
    expect(written.types).toMatchObject({
      '/pkg/main.Balance': {
        type: 'object',
        properties: { days: { type: 'integer' }, person: { type: 'string' } },
        required: ['days', 'person'],
      },
    });
  });

  it("exports a constant's annotations, and where each part of its value is written", async () => {
    const written = await built({ 'main.ista': hosted }, '--start', 'rows', '--const', 'forms');
    expect(written).toMatchObject({
      constants: {
        '/pkg/main.forms': {
          value: ['/pkg/main.approve(Int)', '/pkg/main.reject(Int)'],
          annotations: [{ type: '/pkg/main.Title', value: { text: 'The wiring' } }],
          locations: { '': '/pkg/main:22:15', '/0': '/pkg/main:22:16', '/1': '/pkg/main:22:25' },
        },
      },
    });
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
    expect(run.err).toBe('');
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

/**
 * Boundary types of every form a schema writes: each start echoes what it reads. A type crossing
 * as text, such as a `Duration`, reads only its own text, which a schema of a string doesn't
 * generate; the constant export above holds its JSON.
 */
const boundary = `import JsonBigInt, JsonName from '/std/json'

enum Shape { Circle(radius: Int), Box(width: Int, height: Int), Empty }

struct Person:
  name: String
  age: Int? @JsonName{"years"}
  id: Int @JsonBigInt
  tags: Array<String>
  scores: Map<String, Int>
  pair: (Int, Bool)
  level: "low" | "high"
  shape: Shape
  nick: String = "none"

struct Folder:
  name: String
  children: Array<Folder>

fn echoPerson(value: Person) -> Person: value
fn echoFolder(value: Folder) -> Folder: value
fn echoShapes(value: Array<Shape?>) -> Array<Shape?>: value
`;

describe("an interface's schemas", () => {
  const echoed = echoing(boundary);

  it.each(['echoPerson', 'echoFolder', 'echoShapes'])(
    'of %s admit what the encoder writes, and refuse a part of another type',
    async (name) => {
      const { written, echo } = await echoed;
      const start = written.starts.find(({ key }) => key.startsWith(`/pkg/main.${name}(`));
      const [parameter] = start?.parameters ?? [];
      const valid = validator({ ...asObject(start?.result.schema ?? {}), $defs: written.types });
      await fc.assert(
        fc.asyncProperty(admitted(parameter?.schema ?? {}, written.types), async (value) => {
          const out = await echo(start?.key ?? '', value);
          fc.pre(out !== undefined);
          expect(valid(out)).toBe(true);
          expect(valid(wronged(out))).toBe(false);
        }),
        { numRuns: 20 },
      );
    },
  );
});

/** The interface of the program `main`, built for every function named `echo…`, and a way to start one. */
async function echoing(main: string): Promise<{
  readonly written: ProgramInterface;
  readonly echo: (key: string, value: unknown) => Promise<unknown>;
}> {
  const program = stdProgramOf({ main });
  const names = [...main.matchAll(/^fn (?<name>echo\w+)/gmu)].map(
    ({ groups }) => groups?.name ?? '',
  );
  const compilation = compileDescribed(program, idOf('main'), names, []);
  if (compilation.kind !== 'described') {
    throw new Error(`main doesn't compile: ${compilation.kind}`);
  }
  const outcome = await programInterface(compilation);
  if (outcome.kind !== 'written') {
    throw new Error(JSON.stringify(outcome.problems));
  }
  const { definition } = compilation;
  const keyed = keyedTablesOf({ definition });
  const code = compiledInProcess(definition);
  // What the decoder refuses, such as a `Duration`'s text that isn't one, gives nothing.
  const echo = async (key: string, value: unknown) => {
    const started = startLive(
      keyed,
      { natives: stdNatives, clock: realTime, seed: new Uint8Array(32) },
      { key, arguments: [value] },
      { code },
    );
    const { end } = await started.catch((error: unknown) => {
      if (error instanceof Refusal) {
        return { end: undefined };
      }
      throw error;
    });
    return end?.kind === 'finished' ? (JSON.parse(end.text) as unknown) : undefined;
  };
  return { written: outcome.value, echo };
}

/** Whether a value meets `schema`, read by zod's JSON Schema reader. */
function validator(schema: Readonly<Record<string, unknown>>): (value: unknown) => boolean {
  const read = z.fromJSONSchema(schema as Parameters<typeof z.fromJSONSchema>[0]);
  return (value) => read.safeParse(value).success;
}

function asObject(schema: JsonSchema): Readonly<Record<string, unknown>> {
  return typeof schema === 'object' && schema !== null && !Array.isArray(schema) ? schema : {};
}

/**
 * `value` with one part of another JSON type than it has: itself, or an object's first key's, or
 * an empty object as a number.
 */
function wronged(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return otherThan(value);
  }
  const [key] = Object.keys(value).sort(compareOrdered);
  return key === undefined
    ? 0
    : { ...value, [key]: otherThan((value as Record<string, unknown>)[key]) };
}

/** A value of another JSON type than `value`'s. */
function otherThan(value: unknown): unknown {
  return typeof value === 'string' ? 0 : 'x';
}
