/**
 * End-to-end verification of marks as sets of kinds (docs/proposals/done/23-marks-as-sets.md, Rules 1–8):
 * a mark is a type within `Persistence`, simple is `Never`, `Fn`'s `Kind` is covariant, a mark holds
 * one kind at most, and marks settle by the ordinary rules; a `Send` is a type within `Captures`,
 * covariant too. Each case is a row of the
 * proposal's behaviour table or of its acceptance list.
 */

import { describe, expect, it } from 'vitest';
import { decodeJson } from '../definition/formats/codec.ts';
import { startToEnd, testRuntime } from '../runtime/runtime.test-kit.ts';
import { mainGives } from '../stdlib/prelude/prelude.test-kit.ts';
import { stdProgramOf } from './binder/bind.test-kit.ts';
import { binderDiagnostics } from './binder/diagnostics.ts';
import { reported } from './checker/check.test-kit.ts';
import { checkerDiagnostics } from './checker/diagnostics/index.ts';
import { compiledEncoded, diagnosedAt } from './compile.test-kit.ts';
import { lines } from './parser/parse.test-kit.ts';

/** The codes checking `main.ista` holding `text` reports. */
function codesOf(...text: readonly string[]): readonly number[] {
  return reported(lines(...text)).codes;
}

const {
  cannotInfer,
  captureBeyondSendability,
  holdsBothKinds,
  itemTypes,
  kindsMeet,
  notConforming,
  notMemberArgument,
  typeMismatch,
  unionForMember,
  unmetCondition,
} = checkerDiagnostics;

/** The old mark spellings, interpolated so the rewrite pass's check leaves them as written. */
const old = {
  simple: '"simple"',
  live: '"live"',
  ista: '"ista"',
  mark: 'Mark',
  sendable: '"sendable"',
  inert: '"inert"',
  plain: '"plain"',
  sendability: 'Sendability',
} as const;

/** A struct over a mark, and one of each kind. */
const boxes = [
  'struct Box<M: Persistence> { f: Fn<(), Int, M> }',
  'fn liveBox() -> Box<Live>: Box<Live>{f: live fn(): 1}',
  'fn istaBox() -> Box<Ista>: Box<Ista>{f: ista fn(): 1}',
  'fn simpleBox() -> Box<Never>: Box<Never>{f: fn(): 1}',
  'fn wantsIsta(b: Box<Ista>) -> Int: 1',
];

describe('a mark is a set of kinds (Rules 1, 2)', () => {
  it('fits a struct over a simple mark where one over a kind is expected, never the other kind', () => {
    expect(codesOf(...boxes, 'fn f() -> Int: wantsIsta(simpleBox())')).toEqual([]);
    expect(codesOf(...boxes, 'fn f() -> Int: wantsIsta(liveBox())')).toEqual([typeMismatch.code]);
  });

  it('leaves a user union of the old mark strings plain strings', () => {
    const level = [
      `type Level = ${old.simple} | ${old.live}`,
      'fn pick<T in Level>(a: T, b: T) -> T: a',
    ];
    expect(codesOf(...level, `fn f() -> Level: pick(${old.simple}, ${old.live})`)).toEqual([
      unionForMember.code,
    ]);
  });

  it('spells no mark as a string, nor `Mark`', () => {
    expect(codesOf(`fn f(x: Future<Int, ${old.ista}>) -> Int: 1`)).toEqual([
      notMemberArgument.code,
    ]);
    expect(codesOf(`fn f(x: Fn<(), Int, ${old.simple}>) -> Int: 1`)).toEqual([unmetCondition.code]);
    expect(codesOf(`fn f(x: Fn<(), Int, ${old.live}>) -> Int: 1`)).toEqual([unmetCondition.code]);
    expect(codesOf(`fn f<M in ${old.mark}>(x: Fn<(), Int, M>) -> Int: 1`)).toEqual([
      binderDiagnostics.undeclared.code,
    ]);
  });
});

describe('a mark holds one kind at most (Rule 3)', () => {
  it.each([
    ['a written function type', 'fn f(g: Fn<(), Int, Persistence>) -> Int: 1'],
    ['a written struct', 'fn f(b: Box<Persistence>) -> Int: 1'],
    ['a DataKind bound', 'fn f<T: DataKind<Persistence>>(x: T) -> Int: 1'],
    [
      'a nested struct',
      'struct Outer<T: Persistence> { b: Box<T> }\nfn f(o: Outer<Persistence>) -> Int: 1',
    ],
    [
      'a generic union',
      'M fn f<M: Persistence>(esc g: Fn<(), Int, M>) -> Fn<(), Int, M | Live>: g',
    ],
    [
      'a mark parameter given both',
      'fn pick<M: Persistence>(a: Box<M>, b: Box<M>) -> Box<M>: a\nfn f() -> Box<Ista>: pick(liveBox(), istaBox())',
    ],
  ])('refuses both kinds in %s', (_row, source) => {
    expect(codesOf(...boxes, source)).toEqual([holdsBothKinds.code]);
  });

  it('forms no type of both kinds from boxes of each', () => {
    const pick = 'fn pick<T>(a: T, b: T) -> T: a';
    expect(
      codesOf(...boxes, pick, 'fn f() -> Int:', '  _ = pick(liveBox(), istaBox())', '  1'),
    ).toEqual([cannotInfer.code]);
    expect(codesOf(...boxes, 'fn f() -> Int:', '  _ = [liveBox(), istaBox()]', '  1')).toEqual([
      itemTypes.code,
    ]);
  });
});

describe('marks settle by the ordinary rules (Rules 6, 7)', () => {
  const maker = (condition: string) =>
    `M fn mk<${condition}>() -> Fn<(), Int, M>: fn(): 1\nfn f() -> Int: mk()()`;

  it('settles a mark nothing bounds by its written default, else asks for it', () => {
    expect(codesOf(maker('M: Persistence = Never'))).toEqual([]);
    expect(codesOf(maker('M: Persistence'))).toEqual([cannotInfer.code]);
  });

  it("settles an async head's kind to the calling code's, a sync function given binding nothing", () => {
    const twice =
      'K async fn twice<K in Persistence>(work: Fn<(), Future<Int, K>, K>) -> Int: await work()';
    expect(codesOf(twice, 'ista async fn f() -> Int: await twice(fn(): 1)')).toEqual([]);
    expect(codesOf(twice, 'live async fn f() -> Int: await twice(fn(): 1)')).toEqual([]);
  });
});

describe('a Never lower bound bounds no member parameter (Rule 7), however it is given', () => {
  const status = 'type Status = "a" | "b"';
  const nothing = 'fn nothing() -> Array<Never>: []';

  it('asks for a member parameter nothing else bounds (5100, not 5131)', () => {
    const f = 'fn f<S in Status>(xs: Array<S>) -> Int: 1';
    expect(codesOf(status, f, 'fn g(ys: Array<Never>) -> Int: f(ys)')).toEqual([cannotInfer.code]);
    expect(codesOf(status, f, nothing, 'fn g() -> Int: f(nothing())')).toEqual([cannotInfer.code]);
  });

  it('leaves the member parameter to its other bounds, or its default', () => {
    expect(
      codesOf(
        status,
        'fn f<S in Status>(xs: Array<S>, y: S) -> Int: 1',
        nothing,
        'fn g() -> Int: f(nothing(), "b")',
      ),
    ).toEqual([]);
    expect(
      codesOf(
        status,
        'fn f<S in Status = "a">(xs: Array<S>) -> Int: 1',
        nothing,
        'fn g() -> Int: f(nothing())',
      ),
    ).toEqual([]);
  });
});

describe('DataKind is an upper bound (Rule 8)', () => {
  it('is met by a simple type', () => {
    expect(
      codesOf('fn needs<T: DataKind<Live>>(x: T) -> Int: 1', 'fn f() -> Int: needs(1)'),
    ).toEqual([]);
  });
});

describe('try/catch over a simple work (B241)', () => {
  it('runs a live handler in live code', async () => {
    const program = [
      'fn parsed(text: String) -> Result<Int, String>: Err(text)',
      'live fn fallback(error: String) -> Int: error.length()',
      'live async fn main() -> Int: try { parsed("four") } catch fn(e): fallback(e)',
    ].join('\n');
    const state = await startToEnd(testRuntime(), compiledEncoded(program));
    expect(state.kind === 'finished' ? decodeJson(String(state.outcome)) : state).toBe(4);
  });

  it('names both kinds where an ista work meets a live handler', () => {
    const source = lines(
      'ista fn istaParsed(text: String) -> Result<Int, String>: Err(text)',
      'live fn liveCount() -> Int: 1',
      'ista async fn f() -> Int: try { istaParsed("") } catch fn(e): liveCount()',
    );
    const { diagnostics } = diagnosedAt(stdProgramOf({ 'main.ista': source }), 'main.ista');
    expect(diagnostics.map(({ code, message }) => [code, message])).toEqual([
      [kindsMeet.code, "ista code calls nothing live: 'liveCount' is live (§9.1)."],
    ]);
  });

  it("runs a handler of the code's kind", async () => {
    const declarations = [
      'fn parsed(text: String) -> Result<Int, String>: Err(text)',
      'ista fn fallback(error: String) -> Int: error.length()',
    ].join('\n');
    expect(
      await mainGives('Int', 'try { parsed("four") } catch fn(e): fallback(e)', declarations),
    ).toBe(4);
  });
});

describe('a Send is the set of what tethers a function (Rule 5)', () => {
  const takers = [
    'fn takeSendable(f: Fn<(), Int, Never, Never>) -> Int: f()',
    'fn takeInert(f: Fn<(), Int, Never, Tethered>) -> Int: f()',
    'fn takePlain(f: fn() -> Int) -> Int: f()',
    'fn takeDisposing(f: Fn<(), Int, Never, Disposing>) -> Int: f()',
    'fn keepInert(x: any(Inert)): ()',
  ];

  it.each([
    ['sendable', 'takeSendable', []],
    ['sendable', 'takeInert', []],
    ['sendable', 'takePlain', []],
    ['inert', 'takePlain', []],
    ['inert', 'takeSendable', [typeMismatch.code]],
    ['', 'takeInert', [typeMismatch.code]],
    ['sendable', 'takeDisposing', []],
    ['inert', 'takeDisposing', [typeMismatch.code]],
    ['', 'takeDisposing', [typeMismatch.code]],
  ])('a %s fn given to %s reports %j', (word, taker, codes) => {
    const given = `fn f(g: ${word} fn() -> Int) -> Int: ${taker}(g)`;
    expect(codesOf(...takers, given)).toEqual(codes);
  });

  it('keeps a Send naming Disposing alone a type, neither sendable nor inert', () => {
    const kept = (send: string) => `fn f(g: Fn<(), Int, Never, ${send}>): keepInert(g)`;
    expect(codesOf(...takers, kept('Tethered'))).toEqual([]);
    expect(codesOf(...takers, kept('Disposing'))).toEqual([typeMismatch.code]);
  });

  it('gives a wrapper of a function of S beside an inert capture S | Tethered, never S', () => {
    const wrapper = (send: string) => [
      'shared struct Model { count: Int = 0 }',
      `fn wrap<S: Captures>(esc f: Fn<(), Int, Never, S>, m: Model) -> Fn<(), Int, Never, ${send}>:`,
      '  fn() -> Int: f() + m->count',
    ];
    expect(codesOf(...wrapper('S | Tethered'))).toEqual([]);
    expect(codesOf(...wrapper('S'))).not.toEqual([]);
  });

  it('refuses the old sendability spellings', () => {
    for (const literal of [old.sendable, old.inert, old.plain]) {
      expect(codesOf(`fn f(x: Fn<(), Int, Never, ${literal}>) -> Int: 1`)).toEqual([
        unmetCondition.code,
      ]);
    }
    expect(codesOf(`fn f<S in ${old.sendability}>(x: Fn<(), Int, Never, S>) -> Int: 1`)).toEqual([
      binderDiagnostics.undeclared.code,
    ]);
  });
});

describe('sendability sets through generics, traits and closures (Rule 5)', () => {
  const shared = [
    'shared struct Model { count: Int = 0 }',
    'fn needSendable(f: sendable fn() -> Int) -> Int: f()',
    'fn needInert(f: inert fn() -> Int) -> Int: f()',
    'fn needPlain(f: fn() -> Int) -> Int: f()',
    'fn needDisposing(f: Fn<(), Int, Never, Disposing>) -> Int: f()',
    'fn isSendable<T: Sendable>(x: T) -> Int: 1',
    'fn isInert<T: Inert>(x: T) -> Int: 1',
    'fn wrapAll<S: Captures>(esc f: Fn<(), Int, Never, S>, n: Int) -> Fn<(), Int, Never, S>:',
    '  fn() -> Int: f() + n',
    'fn wrapOver<S: Captures>(esc f: Fn<(), Int, Never, S>, m: Model) -> Fn<(), Int, Never, S | Tethered>:',
    '  fn() -> Int: f() + m->count',
  ];
  const sends: Readonly<Record<string, string>> = {
    sendable: 'sendable fn() -> Int',
    inert: 'inert fn() -> Int',
    plain: 'fn() -> Int',
    disposing: 'Fn<(), Int, Never, Disposing>',
  };
  const given = (kind: string, body: string) =>
    codesOf(...shared, `fn a(g: ${sends[kind]}, m: Model) -> Int: ${body}`);

  it.each([
    ['sendable', []],
    ['inert', [typeMismatch.code]],
    ['plain', [typeMismatch.code]],
  ])(
    'a wrapper keeping S is sendable exactly when its argument is: %s fn reports %j',
    (kind, codes) => {
      expect(given(kind, 'needSendable(wrapAll(g, 1))')).toEqual(codes);
    },
  );

  it.each([
    ['sendable', 'needInert', []],
    ['inert', 'needInert', []],
    ['plain', 'needInert', [typeMismatch.code]],
    ['disposing', 'needPlain', []],
    ['disposing', 'needDisposing', [typeMismatch.code]],
  ])(
    'a wrapper of a %s fn beside an inert capture given to %s reports %j',
    (kind, taker, codes) => {
      expect(given(kind, `${taker}(wrapOver(g, m))`)).toEqual(codes);
    },
  );

  it('keeps no wrapper beside an inert capture sendable, whatever S is', () => {
    expect(given('sendable', 'needSendable(wrapOver(g, m))')).not.toEqual([]);
  });

  it.each([
    ['sendable', 'isSendable', []],
    ['sendable', 'isInert', []],
    ['inert', 'isSendable', [notConforming.code]],
    ['inert', 'isInert', []],
    ['plain', 'isInert', [notConforming.code]],
    ['disposing', 'isInert', [notConforming.code]],
    ['disposing', 'isSendable', [notConforming.code]],
  ])('a %s fn against %s reports %j', (kind, trait, codes) => {
    expect(given(kind, `${trait}(g)`)).toEqual(codes);
  });

  it("derives a struct's covariance in a Send parameter", () => {
    const holder = [
      'struct SendBox<S: Captures> { f: Fn<(), Int, Never, S> }',
      'fn wantsPlain(h: SendBox<Captures>) -> Int: 1',
      'fn wantsSendable(h: SendBox<Never>) -> Int: 1',
    ];
    expect(codesOf(...holder, 'fn a(h: SendBox<Never>) -> Int: wantsPlain(h)')).toEqual([]);
    expect(codesOf(...holder, 'fn a(h: SendBox<Captures>) -> Int: wantsSendable(h)')).toEqual([
      typeMismatch.code,
    ]);
  });

  it('settles a Send parameter nothing bounds on its written default, else asks for it', () => {
    const maker = (parameter: string) => [
      `fn mk<${parameter}>() -> Fn<(), Int, Never, S>: fn() -> Int: 1`,
      'fn use(f: sendable fn() -> Int) -> Int: f()',
    ];
    expect(codesOf(...maker('S: Captures = Never'), 'fn a() -> Int: use(mk())')).toEqual([]);
    expect(codesOf(...maker('S: Captures'), 'fn a() -> Int: mk()()')).toEqual([cannotInfer.code]);
  });

  it.each([
    ['a sendable fn', 'needSendable(fn() -> Int: g())', 'sendable', []],
    ['an inert fn', 'needInert(fn() -> Int: g())', 'inert', []],
    ['an inert fn', 'needSendable(fn() -> Int: g())', 'inert', [captureBeyondSendability.code]],
    ['a plain fn', 'needInert(fn() -> Int: g())', 'plain', [captureBeyondSendability.code]],
    ['a Disposing fn', 'needPlain(fn() -> Int: g())', 'disposing', []],
    ['a Disposing fn', 'needInert(fn() -> Int: g())', 'disposing', [captureBeyondSendability.code]],
  ])('a lambda capturing %s, given to %s', (_, body, kind, codes) => {
    expect(given(kind, body)).toEqual(codes);
  });
});
