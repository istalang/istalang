/**
 * `ista build --interface` writes, beside the module, what a host reads of the program as data
 * (proposal 26 §7): its starts with their signatures, schemas and calls, the host externs the module
 * holds, the packages, the schemas of named types, and each `--const` constant's value as §17.4
 * JSON with every function written as its start key and each part's location.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { interfaceFormat } from '../definition/formats/interface.ts';
import { compareOrdered } from '../foundation/language/values/order.ts';
import { tempProject as project } from '../project/project.test-kit.ts';
import { ista } from './cli.test-kit.ts';
import { built } from './program-interface.test-kit.ts';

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

/** The annotations' type, structured as every type in an interface is, and its schema as written. */
const title = { kind: 'named', name: '/pkg/main.Title', arguments: [] };
const titleSchema = { $ref: '#/$defs/~1pkg~1main.Title' };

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
      annotations: [{ type: title, schema: titleSchema, value: { text: 'Approver' } }],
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
          annotations: [{ type: title, schema: titleSchema, value: { text: 'The wiring' } }],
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
