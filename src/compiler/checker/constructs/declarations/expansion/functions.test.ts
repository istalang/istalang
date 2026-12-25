/**
 * The expansion rule (§8.1) over generated call graphs: a call is reported exactly when it passes
 * a type argument built from the caller's own parameter and the callee leads back to the caller.
 * Checking a module stays lazy: it never checks the body of a generic function it can't reach.
 * A check and a build report it at the same calls, also where one module's witness closes a cycle
 * another module's calls grow, where a constant's call is what reaches it, and where the
 * requirement is called on an `any`, whose witness the value put into it carries.
 */

import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { longTestTimeout } from '../../../../../../test/timeouts.ts';
import { lineMapOf } from '../../../../../foundation/text/line-map.ts';
import { testSideRunner } from '../../../../../runtime/host/side-program.test-kit.ts';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { compileProgram, diagnose } from '../../../../compile.ts';
import type { ProgramDiagnostics } from '../../../../module-diagnostics.ts';
import { programModule } from '../../../../program/modules.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import type { Program } from '../../../../program/program.ts';
import { diagnosedMain } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { checkProgram } from '../../../wiring/program/program-checking.ts';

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

/** A call a runner of the library or the witness makes: of a runner, or of the requirement. */
interface CrossCall {
  /** The caller: a runner's index, or `witness`, the program's own function meeting the trait. */
  readonly from: number | 'witness';
  /** The callee: a runner's index, or `requirement`, which the witness meets. */
  readonly to: number | 'requirement';
  readonly expanding: boolean;
}

const runnerCount = 3;
const runner = fc.nat(runnerCount - 1);

// The witness calls runners only: it is what the requirement leads to.
const crossCalls = fc.array(
  fc
    .record<CrossCall>({
      from: fc.oneof(runner, fc.constant('witness' as const)),
      to: fc.oneof(runner, fc.constant('requirement' as const)),
      expanding: fc.boolean(),
    })
    .filter(({ from, to }) => !(from === 'witness' && to === 'requirement')),
  { maxLength: 8 },
);

/** How a runner takes the `Loop` it calls: a type parameter bound by it, or a value of `any`. */
type Taking = 'bound' | 'any';

/**
 * A library of runners over a `Loop`, each `taking` it, and a program meeting `Loop`, making
 * `made`: the witness calls runners, and `main` runs every function, so a build judges what a
 * check does.
 */
function crossModuleProgram(
  made: readonly CrossCall[],
  taking: Taking = 'bound',
): { main: string; lib: string } {
  const head = taking === 'bound' ? '<S: Loop, X>(s: S, x: X)' : '<X>(s: any(Loop), x: X)';
  const body = (from: CrossCall['from'], self: string) =>
    made
      .filter((call) => call.from === from)
      .map(({ to, expanding }, index) => {
        const argument = expanding ? '[x]' : 'x';
        const call =
          to === 'requirement' ? `${self}.step(${argument})` : `r${to}(${self}, ${argument})`;
        return `  const c${index} = ${call}`;
      });
  const runners = Array.from({ length: runnerCount }, (_, index) => [
    `fn r${index}${head} -> Int:`,
    ...body(index, 's'),
    '  1',
  ]);
  const names = Array.from({ length: runnerCount }, (_, index) => `r${index}`);
  return {
    main: [
      `from '/pkg/lib' import Loop, ${names.join(', ')}`,
      'struct Counter { n: Int }',
      'fn step<X>(self: Counter, x: X) -> Int:',
      ...body('witness', 'self'),
      '  1',
      'live async fn main() -> Int:',
      ...names.map((name, index) => `  const c${index} = ${name}(Counter{n: 0}, 1)`),
      '  step(Counter{n: 0}, 1)',
    ].join('\n'),
    lib: ['trait Loop { fn step<X>(self: Self, x: X) -> Int }', ...runners.flat()].join('\n'),
  };
}

/** Whether `made` holds an expanding call on a cycle, the requirement leading to its witness. */
function growsEndlessly(made: readonly CrossCall[]): boolean {
  const node = (end: CrossCall['from'] | CrossCall['to']) =>
    typeof end === 'number' ? end + 1 : 0;
  const edges = made.map(({ from, to, expanding }) => ({
    from: node(from),
    to: node(to),
    expanding,
  }));
  return edges.some(
    (call) => call.expanding && (call.to === call.from || leadsTo(edges, call.to, call.from)),
  );
}

/** Where `diagnostics` report an endless instantiation: each one's module and text. */
function endlessIn(diagnostics: ProgramDiagnostics): readonly string[] {
  return [...diagnostics]
    .flatMap(([module, { source, diagnostics: each }]) =>
      each
        .filter(({ code }) => code === checkerDiagnostics.expandingInstantiation.code)
        .map(({ span }) => `${module} ${span.start}: ${source.text.slice(span.start, span.end)}`),
    )
    .sort();
}

/** Where a build of `program` from `main` reports an endless instantiation; none when it builds. */
function endlessBuilding(program: Program): readonly string[] {
  const built = compileProgram(program, idOf('main'));
  return built.kind === 'failed' ? endlessIn(built.diagnostics) : [];
}

describe('endless instantiation', () => {
  it('is reported at exactly the expanding calls on a cycle', {
    timeout: longTestTimeout,
  }, () => {
    fc.assert(
      fc.property(calls, (made) => {
        const { text, lines } = programMaking(made);
        const { source, diagnostics } = diagnosedMain(text);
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

  /** A trait whose requirement is generic, met by `Counter` calling back through `call`. */
  const looping = (call: string) => [
    'trait Loop { fn step<X>(self: Self, x: X) -> Int }',
    'struct Counter { n: Int }',
    `fn step<X>(self: Counter, x: X) -> Int: ${call}`,
  ];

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

  it.each(mutuallyRecursive)(
    'fails compiling through mutually recursive callees, never overflowing lowering %#',
    (...lines) => {
      const main = [...lines, 'live async fn main() -> Int:', '  step(Counter{n: 0}, 1)'].join(
        '\n',
      );
      expect(compileProgram(stdProgramOf({ main }), idOf('main')).kind).toBe('failed');
    },
  );

  it('is reported by a check and by a build at the same calls, across the modules making the cycle', {
    timeout: longTestTimeout,
  }, () => {
    fc.assert(
      fc.property(crossCalls, fc.constantFrom<Taking>('bound', 'any'), (made, taking) => {
        const program = stdProgramOf(crossModuleProgram(made, taking));
        const checked = endlessIn(diagnose(program));
        expect(checked.length > 0).toBe(growsEndlessly(made));
        expect(endlessBuilding(program)).toEqual(checked);
      }),
      {
        numRuns: 60,
        // A cycle only the program's witness closes, grown by a call of the library's alone.
        examples: [
          ...(['bound', 'any'] as const).flatMap((taking): [readonly CrossCall[], Taking][] => [
            [
              [
                { from: 0, to: 'requirement', expanding: true },
                { from: 'witness', to: 0, expanding: false },
              ],
              taking,
            ],
            [
              [
                { from: 0, to: 1, expanding: true },
                { from: 'witness', to: 0, expanding: false },
                { from: 1, to: 'requirement', expanding: false },
              ],
              taking,
            ],
          ]),
        ],
      },
    );
  });

  it("stops a build at a constant's call reaching one, never following it", () => {
    const main = [
      'fn endless<T>(x: T) -> Int: endless([x])',
      'const reached = endless(1)',
      'live async fn main() -> Int: reached',
    ].join('\n');
    const program = stdProgramOf({ main }, undefined, undefined, testSideRunner);
    const at = ['/pkg/main 28: endless([x])'];
    expect({ checked: endlessIn(diagnose(program)), built: endlessBuilding(program) }).toEqual({
      checked: at,
      built: at,
    });
  });

  /** A requirement called on an `any`, growing, and a `Counter` to put in. */
  const dispatching = [
    'trait Loop { fn step<X>(self: Self, x: X) -> Int }',
    'fn run<X>(s: any(Loop), x: X) -> Int: s.step([x])',
    'struct Counter { n: Int }',
  ];

  /** Programs whose cycle comes back through a value put into an `any`, by who puts it in. */
  const putIntoAny = {
    'the witness itself': [
      'fn step<X>(self: Counter, x: X) -> Int: run(self, x)',
      'live async fn main() -> Int: run(Counter{n: 1}, 1)',
    ],
    'a constant alone': [
      'const held: any(Loop) = Counter{n: 1}',
      'fn step<X>(self: Counter, x: X) -> Int: run(held, x)',
      'live async fn main() -> Int: run(held, 1)',
    ],
    "a constant, reached by another constant's call": [
      'const held: any(Loop) = Counter{n: 1}',
      'fn step<X>(self: Counter, x: X) -> Int: run(held, x)',
      'const got = run(held, 1)',
      'live async fn main() -> Int: got',
    ],
    'a function its type parameter stands for the value in': [
      'fn wrap<T: Loop, X>(t: T, x: X) -> Int: run(t, x)',
      'fn step<X>(self: Counter, x: X) -> Int: wrap(self, x)',
      'live async fn main() -> Int: wrap(Counter{n: 1}, 1)',
    ],
    "a function reading it off a struct condition's field, called by a constant": [
      'struct Wrap { loop: Counter }',
      'fn wrap<S: { loop: Loop }>(s: S) -> any(Loop): s.loop',
      'const held = wrap(Wrap{loop: Counter{n: 1}})',
      'fn step<X>(self: Counter, x: X) -> Int: run(held, x)',
      'live async fn main() -> Int: run(held, 1)',
    ],
  };

  it.each(Object.entries(putIntoAny))(
    'is reported by a check and by a build where a requirement is called on an any put in by %s',
    (_by, lines) => {
      const main = [...dispatching, ...lines].join('\n');
      const program = stdProgramOf({ main }, undefined, undefined, testSideRunner);
      const at = [`/pkg/main ${main.indexOf('s.step([x])')}: s.step([x])`];
      expect({ checked: endlessIn(diagnose(program)), built: endlessBuilding(program) }).toEqual({
        checked: at,
        built: at,
      });
    },
  );

  it('builds a requirement called on an any whose witnesses never come back', () => {
    const main = [
      ...dispatching,
      'const held: any(Loop) = Counter{n: 1}',
      'fn step<X>(self: Counter, x: X) -> Int: 1',
      'live async fn main() -> Int: run(held, 1)',
    ].join('\n');
    expect(compileProgram(stdProgramOf({ main }), idOf('main')).kind).toBe('compiled');
  });

  it('names the call growing a cycle where it is reported at the call closing it', () => {
    const program = stdProgramOf({
      main: "from '/pkg/lib' import Loop, run\nstruct Counter { n: Int }\nfn step<X>(self: Counter, x: X) -> Int: run(self, x)",
      lib: 'trait Loop { fn step<X>(self: Self, x: X) -> Int }\nfn run<S: Loop, X>(s: S, x: X) -> Int: s.step([x])',
    });
    const [closing] = checkProgram(program).diagnosticsOf(idOf('main'));
    const lib = programModule(program, idOf('lib')).tree.source.text;
    expect(
      closing?.related.map(({ module, span }) => [module, lib.slice(span.start, span.end)]),
    ).toEqual([[idOf('lib'), 's.step([x])']]);
  });

  it("checks no body a module's own generic functions don't reach", () => {
    const program = stdProgramOf({
      main: "from '/pkg/lib' import helper\nfn useIt() -> Int: helper()",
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
