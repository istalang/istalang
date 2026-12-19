/**
 * `ista build --interface` writes, beside the module, what a host reads of the program as data
 * (proposal 26 §7): its starts with their signatures and schemas, the host externs the module
 * holds, which any start may call, the packages, the schemas of named types, and each `--const` constant's value as §17.4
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
  it('lists each start with its signature', async () => {
    const written = await built({ 'main.ista': hosted }, '--start', 'approve', '--start', 'reject');
    expect(written).toMatchObject({
      packages: {},
      starts: [
        {
          key: '/pkg/main.approve(Int)',
          mark: null,
          async: false,
          parameters: [{ name: 'amount', type: { kind: 'primitive', name: 'Int' } }],
          result: { schema: { type: 'integer' } },
          location: '/pkg/main:18:4',
        },
        { key: '/pkg/main.reject(Int)' },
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

  it('builds, with --const alone, every start of a whole build, with no main', async () => {
    const written = await built({ 'main.ista': hosted }, '--const', 'forms');
    if (!('starts' in written)) {
      throw new Error(written.err);
    }
    expect(written.starts.map(({ key }) => key).sort()).toEqual([
      '/pkg/main.approve(Int)',
      '/pkg/main.reject(Int)',
      '/pkg/main.rows()',
    ]);
  });

  it("builds, with --const and --start, the starts named and the constants' functions", async () => {
    const written = await built({ 'main.ista': hosted }, '--const', 'forms', '--start', 'approve');
    if (!('starts' in written)) {
      throw new Error(written.err);
    }
    expect(written.starts.map(({ key }) => key).sort()).toEqual([
      '/pkg/main.approve(Int)',
      '/pkg/main.reject(Int)',
    ]);
  });

  it('keys a lambda inside an exported constant by its place, and lists it as a start', async () => {
    const files = {
      'main.ista': 'struct Form { run: fn(Int) -> Int }\nconst form = Form{run: fn(n): n + 1}\n',
    };
    const written = await built(files, '--const', 'form');
    if (!('starts' in written)) {
      throw new Error(written.err);
    }
    expect(written.constants['/pkg/main.form']?.value).toEqual({ run: '/pkg/main.form.run(Int)' });
    expect(written.starts.map(({ key }) => key)).toEqual(['/pkg/main.form.run(Int)']);
  });

  it('refuses a function in an exported constant that no host may start, where it is written', async () => {
    const files = {
      'main.ista':
        'struct Form { run: fn(fn() -> Int) -> Int }\nconst form = Form{run: fn(f): f()}\nfn other() -> Int: 0\n',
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
