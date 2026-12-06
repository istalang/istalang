/**
 * The expansion rule (§8.1) over generated call graphs: a call is reported exactly when it passes
 * a type argument built from the caller's own parameter and the callee leads back to the caller.
 * Checking a module stays lazy: it never checks the body of a generic function it can't reach.
 */

import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { slowTestTimeout } from '../../../../../../test/timeouts.ts';
import { lineMapOf } from '../../../../../foundation/text/line-map.ts';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../../compile.test-kit.ts';
import { compileProgram } from '../../../../compile.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import { checkProgram } from '../../../check.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

/** A call from `f<from>` to `f<to>`, passing `x` itself or `[x]`, an array built from it. */
interface Call {
  readonly from: number;
  readonly to: number;
  readonly expanding: boolean;
}

const functionCount = 4;

const calls = fc.array(
  fc.record({
    from: fc.nat(functionCount - 1),
    to: fc.nat(functionCount - 1),
    expanding: fc.boolean(),
  }),
  { maxLength: 8 },
);

/** The program making `made`, and the line each call is on. */
function programMaking(made: readonly Call[]): { text: string; lines: Map<Call, number> } {
  const text: string[] = [];
  const lines = new Map<Call, number>();
  for (let index = 0; index < functionCount; index += 1) {
    text.push(`fn f${index}<T>(x: T) -> Int:`);
    for (const call of made.filter(({ from }) => from === index)) {
      lines.set(call, text.length + 1);
      text.push(`  const c${lines.size} = f${call.to}(${call.expanding ? '[x]' : 'x'})`);
    }
    text.push('  1');
  }
  return { text: text.join('\n'), lines };
}

/** Whether `f<from>` calls `f<to>`, directly or through others. */
function leadsTo(made: readonly Call[], from: number, to: number): boolean {
  const reached = new Set<number>();
  const pending = [from];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    for (const call of made.filter((each) => each.from === node && !reached.has(each.to))) {
      reached.add(call.to);
      pending.push(call.to);
    }
  }
  return reached.has(to);
}

describe('endless instantiation', () => {
  it('is reported at exactly the expanding calls on a cycle', {
    timeout: slowTestTimeout,
  }, () => {
    fc.assert(
      fc.property(calls, (made) => {
        const { text, lines } = programMaking(made);
        const { source, diagnostics } = diagnosedAt(stdProgramOf({ main: text }), 'main');
        const reported = diagnostics
          .filter(({ code }) => code === checkerDiagnostics.expandingInstantiation.code)
          .map(({ span }) => lineMapOf(source).positionAt(span.start).line + 1);
        const expected = made
          .filter(
            (call) =>
              call.expanding && (call.to === call.from || leadsTo(made, call.to, call.from)),
          )
          .map((call) => lines.get(call));
        expect(reported.sort()).toEqual(expected.sort());
      }),
      { numRuns: 60 },
    );
  });

  it("never forms where a codec would spawn: an ista one meets no codec's requirement (§9.3)", () => {
    const main = [
      "import Json from '/std/json'\nimport * as runtime from '/std/runtime'",
      'struct Box<T> { value: T }',
      'fn leaf<T: Sendable>(x: T) -> Box<T>: Box{value: x}',
      'ista fn toJson<T: Sendable>(self: Box<T>) -> Json:',
      '  _ = spawn leaf(self)',
      '  none',
      'live async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): { _ = spawn leaf(1); 0 }',
    ].join('\n');
    const { diagnostics } = diagnosedAt(stdProgramOf({ main }), 'main');
    expect(diagnostics.map(({ code }) => code)).toEqual([]);
  });

  /** A trait whose requirement is generic, met by `Counter` calling back through `call`. */
  const looping = (call: string) => [
    'trait Loop { fn step<X>(self: Self, x: X) -> Int }',
    'struct Counter { n: Int }',
    `fn step<X>(self: Counter, x: X) -> Int: ${call}`,
  ];

  /** The lines each expanding instantiation is reported on, in `key`'s module. */
  const reportedLines = (files: Record<string, string>, key = 'main') => {
    const { source, diagnostics } = diagnosedAt(stdProgramOf(files), key);
    return diagnostics
      .filter(({ code }) => code === checkerDiagnostics.expandingInstantiation.code)
      .map(({ span }) => lineMapOf(source).positionAt(span.start).line + 1);
  };

  /** A requirement called on a struct condition's field, reached through a cycle of two callees. */
  const mutuallyRecursive = [
    [
      ...looping('ping(Wrap{loop: self}, (x,), 1)'),
      'struct Wrap { loop: Counter }',
      'fn ping<S: { loop: Loop }, X>(s: S, x: X, n: Int) -> Int: if n > 0: pong(s, x, n - 1) else: 0',
      'fn pong<S: { loop: Loop }, X>(s: S, x: X, n: Int) -> Int: if n > 0: ping(s, x, n - 1) else: s.loop.step(x)',
    ],
    [
      ...looping('ping(Wrap{loop: self}, (x,), 1)'),
      'struct Wrap { loop: Counter }',
      'fn ping<S: { loop: Loop }, X>(s: S, x: X, n: Int) -> Int: if n > 0: pong(s, x, n - 1) else: 0',
      'fn pong<S: { loop: Loop }, X>(s: S, x: X, n: Int) -> Int: if n > 0: ping(s, x, n - 1) else: leaf(s, x)',
      'fn leaf<S: { loop: Loop }, X>(s: S, x: X) -> Int: s.loop.step(x)',
    ],
  ];

  it.each<readonly [string, readonly string[]]>([
    [
      "a struct condition's field",
      [
        ...looping('run(Wrap{loop: self}, (x,))'),
        'struct Wrap { loop: Counter }',
        'fn run<S: { loop: Loop }, X>(s: S, x: X) -> Int: s.loop.step(x)',
      ],
    ],
    [
      'an associated type',
      [
        ...looping('run<Home, (X,)>(self, (x,))'),
        'trait Has { type Data: Loop }',
        'struct Home { n: Int, type Data = Counter }',
        'fn run<H: Has, X>(d: H.Data, x: X) -> Int: d.step(x)',
      ],
    ],
    [
      'a union meeting the trait through its members',
      [
        ...looping('run(Other{n: 0}, (x,))'),
        'struct Other { n: Int }',
        'fn step<X>(self: Other, x: X) -> Int: 0',
        'fn run<X>(u: Counter | Other, x: X) -> Int: u.step(x)',
      ],
    ],
    [
      "a struct condition's field, in a generic callee",
      [
        ...looping('run(Wrap{loop: self}, (x,))'),
        'struct Wrap { loop: Counter }',
        'fn run<S: { loop: Loop }, X>(s: S, x: X) -> Int: inner(s, x)',
        'fn inner<S: { loop: Loop }, X>(s: S, x: X) -> Int: s.loop.step(x)',
      ],
    ],
    [
      "a struct condition's field, in a recursive callee",
      [
        ...looping('run(Wrap{loop: self}, (x,), 1)'),
        'struct Wrap { loop: Counter }',
        'fn run<S: { loop: Loop }, X>(s: S, x: X, n: Int) -> Int:',
        '  if n > 0: run(s, x, n - 1) else: s.loop.step(x)',
      ],
    ],
    ...mutuallyRecursive.map((lines, index): readonly [string, readonly string[]] => [
      `a struct condition's field, in mutually recursive callees (${index})`,
      lines,
    ]),
  ])(
    'is reported through a requirement called on %s, whose witness no list chooses',
    (_on, lines) => {
      expect(reportedLines({ main: lines.join('\n') })).toEqual([3]);
    },
  );

  it.each([
    [
      "a struct condition's field",
      [
        ...looping('run(Wrap{loop: self}, x)'),
        'struct Wrap { loop: Counter }',
        'fn run<S: { loop: Loop }, X>(s: S, x: X) -> Int: s.loop.step(x)',
      ],
    ],
    [
      'an associated type',
      [
        ...looping('run<Home, X>(Counter{n: 0}, x)'),
        'trait Has { type Data: Loop }',
        'struct Home { n: Int, type Data = Counter }',
        'fn run<H: Has, X>(d: H.Data, x: X) -> Int: d.step(x)',
      ],
    ],
    [
      'a union meeting the trait through its members',
      [
        ...looping('run(Other{n: 0}, x)'),
        'struct Other { n: Int }',
        'fn step<X>(self: Other, x: X) -> Int: 0',
        'fn run<X>(u: Counter | Other, x: X) -> Int: u.step(x)',
      ],
    ],
  ])(
    'is not reported through a requirement called on %s when its argument never grows',
    (_on, lines) => {
      expect(reportedLines({ main: lines.join('\n') })).toEqual([]);
    },
  );

  it.each(mutuallyRecursive)(
    'fails compiling through mutually recursive callees, never overflowing lowering %#',
    (...lines) => {
      const main = [...lines, 'live async fn main() -> Int:', '  step(Counter{n: 0}, 1)'].join(
        '\n',
      );
      expect(compileProgram(stdProgramOf({ main }), idOf('main')).kind).toBe('failed');
    },
  );

  it('is reported where a call chooses the witness a module it never imports grows', () => {
    const lib = [
      'trait Loop { fn step<X>(self: Self, x: X) -> Int }',
      'fn run<S: { loop: Loop }, X>(s: S, x: X) -> Int: s.loop.step((x,))',
    ];
    const main = [
      "import Loop, run from '/pkg/lib'",
      ...looping('run(Wrap{loop: self}, x)').slice(1),
      'struct Wrap { loop: Counter }',
    ];
    const files = { main: main.join('\n'), lib: lib.join('\n') };
    expect([reportedLines(files), reportedLines(files, 'lib')]).toEqual([[3], []]);
  });

  it("checks no body a module's own generic functions don't reach", () => {
    const program = stdProgramOf({
      main: "import helper from '/pkg/lib'\nfn useIt() -> Int: helper()",
      lib: 'fn helper() -> Int: 1\nfn grow<T>(x: T) -> Int:\n  grow([x])',
    });
    const checker = checkProgram(program);
    const bodyOf = vi.spyOn(checker, 'bodyOf');
    checker.diagnosticsOf(idOf('main'));
    expect(bodyOf.mock.calls.map(([declaration]) => declaration.name.text)).not.toContain('grow');
    const codes = checker.diagnosticsOf(idOf('lib')).map(({ code }) => code);
    expect(codes).toContain(checkerDiagnostics.expandingInstantiation.code);
  });
});
