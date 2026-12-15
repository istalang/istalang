/**
 * What hosted apps need of the checker (hosted-apps plan § P1), each as a program a user writes:
 * `select` cases that don't see each other's assignments, `Json` and function values that infer
 * from what they are expected to give, codecs for a struct computed over a type parameter's keys,
 * and the four messages that lead to a fix. The two ownership messages (5725, 5230) are read off
 * the real FormBuilder library, copied with the author's workaround removed, because a plain
 * program does not reach them. Messages are asserted by what they must name, not their wording.
 */

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { ista } from '../../src/cli/cli.test-kit.ts';
import { stdProgramOf } from '../../src/compiler/binder/bind.test-kit.ts';
import { reported } from '../../src/compiler/checker/check.test-kit.ts';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { checkedAfterStd, diagnosedAt } from '../../src/compiler/compile.test-kit.ts';
import { mainGives } from '../../src/stdlib/prelude/prelude.test-kit.ts';
import { slowTestTimeout } from '../timeouts.ts';

/** The messages `text` is reported with, as module `main.ista`. */
function messagesOf(text: string): readonly string[] {
  const program = stdProgramOf({ 'main.ista': text });
  checkedAfterStd(program);
  return diagnosedAt(program, 'main.ista').diagnostics.map(({ message }) => message);
}

describe('select', () => {
  const inbox = "import Inbox from '/std/inbox'";

  it('lets a loop leave through one case while another assigns what the loop tests', () => {
    const source = [
      inbox,
      'ista async fn first(a: Inbox<Int>, b: Inbox<Int>) -> Int:',
      '  let got: Int? = none',
      '  while got == none:',
      '    await select:',
      '      case a.receive() as x:',
      '        got = x',
      '      case b.receive() as y:',
      '        return y',
      '  got',
    ].join('\n');
    expect(reported(source).codes).toEqual([]);
  });

  it("refuses a case reading what a sibling case's body assigned", () => {
    const source = [
      inbox,
      'ista async fn u(a: Inbox<Int>, b: Inbox<Int>) -> Int:',
      '  let got: Int? = none',
      '  await select:',
      '    case a.receive() as x:',
      '      got = x',
      '      0',
      '    case b.receive() as y:',
      '      got + y',
    ].join('\n');
    expect(reported(source).codes).toEqual([checkerDiagnostics.operatorTypes.code]);
  });

  it('joins the cases that end: after it, only what every ending case assigned holds', () => {
    const assignsBoth = (second: string) =>
      [
        inbox,
        'ista async fn f(a: Inbox<Int>, b: Inbox<Int>) -> Int:',
        '  let got: Int? = none',
        '  await select:',
        '    case a.receive() as x: { got = x; 0 }',
        `    case b.receive() as y: ${second}`,
        '  got + 1',
      ].join('\n');
    expect(reported(assignsBoth('{ got = y; 0 }')).codes).toEqual([]);
    expect(reported(assignsBoth('0')).codes).not.toEqual([]);
  });
});

describe('Json and function values inferred from what is expected', () => {
  const header = [
    "import * as json from '/std/json'",
    "import * as runtime from '/std/runtime'",
    "import Json from '/std/json'",
  ];

  it.each([
    [
      'a job that gives Json',
      [
        'extern live async fn fetch() -> Json',
        'ista async fn f() -> Json: await runtime.delegate fetch()',
      ],
    ],
    ['json.parse into Result<Json>', ['fn f(s: String) -> Result<Json>: json.parse(s)']],
    [
      'a generic function named as a value of an invariant result',
      [
        'struct Box<T: Inert> { w: Shared<T?> }',
        'fn mk<T: Inert>(data: T?) -> Box<T>: Box{w: new Shared<T?>{value: data}}',
        'fn f():',
        '  const g: fn(String?) -> Box<String?> = mk',
        '  ()',
      ],
    ],
    [
      'an optional type argument meeting a trait through its static make',
      [
        'struct G { n: Int = 0 }',
        'trait Node:',
        '  type Seen: Inert',
        '  fn Self.make(g: G, data: Self.Seen?) -> Self',
        'struct Box<T: Inert>:',
        '  w: Shared<T?>',
        '  type Seen = T?',
        'fn Box.make<T: Inert>(g: G, data: T?) -> Box<T>: Box{w: new Shared<T?>{value: data}}',
        'fn need<N: Node>(n: N): ()',
        'fn f(b: Box<String?>): need(b)',
      ],
    ],
  ])('checks %s', (_name, lines) => {
    expect(reported([...header, ...lines].join('\n')).codes).toEqual([]);
  });

  it('still refuses a function value whose result differs from the one expected', () => {
    const source = [
      'struct Box<T: Inert> { w: Shared<T?> }',
      'fn mk<T: Inert>(data: T?) -> Box<T>: Box{w: new Shared<T?>{value: data}}',
      'fn f():',
      '  const g: fn(String?) -> Box<Int> = mk',
      '  ()',
    ].join('\n');
    expect(reported(source).codes).not.toEqual([]);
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

describe('the messages', () => {
  const keyed = [
    "import Encodable from '/std/json'",
    'struct Table<R> { _key: String }',
    'struct Balance { person: String, days: Int }',
    'fn eq<R: { [_]: Encodable }, K in keyof(R)>(self: Table<R>, field: K, value: R[K]) -> Int: 0',
  ];

  it.each([
    ['a literal', 'fn use(t: Table<Balance>) -> Int: t.eq("persn", "u1")'],
    ['a constant', 'fn use(t: Table<Balance>) -> Int:\n  const f = "persn"\n  t.eq(f, "u1")'],
  ])('name the union and the key of %s outside a member parameter', (_name, use) => {
    const [message] = messagesOf([...keyed, use].join('\n'));
    expect(message).toContain('"days" | "person"');
    expect(message).toContain('"persn"');
    expect(message).not.toMatch(bareMismatch);
  });

  it('say, for a variant a prelude type shares its name with, to qualify it', () => {
    const outcome = [
      'struct Decision { ok: Bool }',
      'struct Cancel { reason: String }',
      'enum Outcome { Decided(decision: Decision), Cancelled(cancel: Cancel) }',
    ];
    const bare = [
      ...outcome,
      'fn f(o: Outcome) -> String:',
      '  match o:',
      '    case Decided(d): "d"',
      '    case Cancelled(c): c.reason',
      'fn g(c: Cancel) -> Outcome: Cancelled(c)',
    ];
    const messages = messagesOf(bare.join('\n'));
    expect(messages).toHaveLength(2);
    for (const message of messages) {
      expect(message).toContain('Outcome.Cancelled');
    }
    const qualified = [
      ...outcome,
      'fn f(o: Outcome) -> String:',
      '  match o:',
      '    case Outcome.Decided(d): "d"',
      '    case Outcome.Cancelled(c): c.reason',
      'fn g(c: Cancel) -> Outcome: Outcome.Cancelled(c)',
    ];
    expect(reported(qualified.join('\n')).codes).toEqual([]);
  });
});

const separationCode = /5725/u;
const sendableRemedy = /sendable/u;
const inertRemedy = /inert/u;
const extraHolderReport = /error 5230/gu;
const otherHolder = /while state behind a handle still holds it/u;
const bareMismatch = /Expected K\b/u;

describe('the ownership messages, read off FormBuilder as a library shows them', () => {
  const examples = fileURLToPath(new URL('../../examples/', import.meta.url));
  const roots: string[] = [];
  afterAll(() => {
    for (const root of roots) {
      rmSync(root, { recursive: true, force: true });
    }
  });

  /** `bpms-app` beside FormBuilder, its `forms.ista` rewritten by `edits`, checked in place. */
  function checkedWith(...edits: readonly (readonly [string, string])[]) {
    const root = mkdtempSync(join(tmpdir(), 'ista-p1-'));
    roots.push(root);
    cpSync(examples, root, {
      recursive: true,
      filter: (from) => !from.includes('node_modules'),
    });
    const forms = join(root, 'bpms-app/bpms/forms.ista');
    let text = readFileSync(forms, 'utf8');
    for (const [from, to] of edits) {
      if (!text.includes(from)) {
        throw new Error(`forms.ista no longer holds ${JSON.stringify(from)}: update this test`);
      }
      text = text.replaceAll(from, to);
    }
    writeFileSync(forms, text);
    return ista(join(root, 'bpms-app/bpms'), 'check', 'forms.ista');
  }

  it(
    'suggests sendable or inert where two plain function parameters may share',
    async () => {
      const run = await checkedWith(
        ['open: sendable fn', 'open: fn'],
        ['check: sendable live', 'check: live'],
      );
      expect(run.err + run.out).toMatch(separationCode);
      expect(run.err + run.out).toMatch(sendableRemedy);
      expect(run.err + run.out).toMatch(inertRemedy);
    },
    slowTestTimeout,
  );

  it(
    'names the other holder of a value a wait may copy, in one report',
    async () => {
      const run = await checkedWith([
        'clone(open(none).validate(value))',
        'open(none).validate(value)',
      ]);
      const output = run.err + run.out;
      expect(output.match(extraHolderReport)).toHaveLength(1);
      expect(output).toMatch(otherHolder);
    },
    slowTestTimeout,
  );
});
