/**
 * The coordinator's results: diagnostics from every phase so far, merged per module, keyed by the
 * module's id, and derived once per program. That a Definition never shows the numbers types are
 * keyed by is the corpus sweep's (test/sweep/checks/compile-order.ts).
 */

import { describe, expect, it } from 'vitest';
import { type Batch, batchOf } from '../../test/conformance/harness/batch.ts';
import { sampledByChapter } from '../../test/conformance/harness/sample.ts';
import {
  conformanceModules,
  invalidPrograms,
  moduleKeyOf,
} from '../../test/conformance/harness/tree.ts';
import type { Prepare } from '../../test/golden/pipeline/index.ts';
import { codesIn, reportedIn } from '../foundation/diagnostics/diagnostic.test-kit.ts';
import { isError } from '../foundation/diagnostics/diagnostic.ts';
import { stdModuleSources } from '../stdlib/std-sources.ts';
import { stdEnvironment, stdlibLoader, stdModuleOf, stdRoles } from '../stdlib/stdlib-loader.ts';
import { stdProgramOf } from './binder/bind.test-kit.ts';
import { binderDiagnostics } from './binder/diagnostics.ts';
import { diagnosedMain } from './checker/check.test-kit.ts';
import { checkerDiagnostics } from './checker/diagnostics/index.ts';
import { diagnosedAt } from './compile.test-kit.ts';
import { compileProgram, diagnose, diagnoseModule } from './compile.ts';
import type { ModuleDiagnostics } from './module-diagnostics.ts';
import { programDiagnostics } from './program/diagnostics.ts';
import { stdModuleId } from './program/module-ids.ts';
import { idOf, programOf } from './program/program.test-kit.ts';
import { buildProgram, type Program } from './program/program.ts';
import { scannerDiagnostics } from './scanner/diagnostics.ts';

describe('diagnose', () => {
  it('reports every module by id, clean ones included, in load order', () => {
    const results = diagnose(programOf({ main: "from '/pkg/a' import a", a: 'fn a(): 1' }));
    expect(
      [...results].map(([id, result]) => [id, result.source.path, result.diagnostics]),
    ).toEqual([
      [idOf('main'), 'main', []],
      [idOf('a'), 'a', []],
    ]);
  });

  it('merges the diagnostics of every phase, by position', () => {
    const text = [
      "from './gone' import a",
      'fn f():',
      '  const n = 1__0',
      '  const m = nope',
      '  n + true',
      "from '/pkg/gone/too' import b",
    ].join('\n');
    const { source, diagnostics } = diagnosedAt(programOf({ 'main.ista': text }), 'main.ista');
    const { unresolvedImport } = programDiagnostics;
    expect(reportedIn(source, diagnostics)).toEqual({
      codes: [
        unresolvedImport.code,
        scannerDiagnostics.misplacedSeparator.code,
        binderDiagnostics.undeclared.code,
        checkerDiagnostics.operatorTypes.code,
        unresolvedImport.code,
      ],
      spanTexts: ["'./gone'", '__', 'nope', 'n + true', "'/pkg/gone/too'"],
    });
  });

  it('derives once per program', () => {
    const program = programOf({ 'main.ista': '' });
    expect(diagnose(program)).toBe(diagnose(program));
  });
});

describe('a mistake in a std body', () => {
  /** A program calling `badLen`, which the std's `strings` declares as `declared`. */
  function usingBadLen(declared: string): Program {
    const sources = { ...stdModuleSources, strings: `${stdModuleSources.strings}\n${declared}\n` };
    return programOf(
      {
        'main.ista': `from '/std/strings' import badLen\nlive async fn main() -> Int: "ab".badLen()`,
      },
      stdEnvironment([], sources),
    );
  }

  it.each([
    ['a name', 'fn badLen(self: String) -> Int: nope(self)', 'nope(self)'],
    ['a type', 'fn badLen(self: String) -> Int: "x"', '"x"'],
    [
      'a function the one called calls',
      'fn badLen(self: String) -> Int: inner(self)\nfn inner(s: String) -> Int: nope(s)',
      'nope(s)',
    ],
  ])(
    'the program uses, %s, is reported in the std module and fails the compile',
    (_, declared, spanText) => {
      const program = usingBadLen(declared);
      const strings = diagnose(program).get(stdModuleId('strings'));
      expect(
        strings?.diagnostics
          .filter(isError)
          .map(({ span }) => strings.source.text.slice(span.start, span.end)),
      ).toEqual([spanText]);
      expect(compileProgram(program, idOf('main.ista')).kind).toBe('failed');
    },
  );

  it('a std module named as a root uses is reported, as a root is checked whole', () => {
    const sources = {
      ...stdModuleSources,
      strings: `${stdModuleSources.strings}\nfn badLen(self: String) -> Int: nope(self)\n`,
      math: `${stdModuleSources.math}\nfrom '/std/strings' import badLen\nfn usesBadLen() -> Int: "ab".badLen()\n`,
    };
    const program = buildProgram({
      ...stdEnvironment([], sources),
      roots: [stdModuleOf('math', sources)],
    });
    expect(codesIn(diagnose(program).get(stdModuleId('strings'))?.diagnostics ?? [])).toEqual([
      checkerDiagnostics.noFunctionNamed.code,
    ]);
  });

  it('the program never uses is not reported: a compile checks no std module whole', () => {
    const sources = {
      ...stdModuleSources,
      strings: `${stdModuleSources.strings}\nfn unused() -> Int: nope()\n`,
    };
    const program = programOf(
      { 'main.ista': "from '/std/strings' import * as strings" },
      stdEnvironment([], sources),
    );
    expect(diagnose(program).get(stdModuleId('strings'))?.diagnostics).toEqual([]);
  });
});

describe('diagnostics, whatever order modules are asked in', () => {
  const lib = [
    'struct Sealed<X: Sendable> { value: X }',
    'struct Box<T, U = Sealed<Slot<Int>>> { first: T }',
  ].join('\n');
  const main = "from '/pkg/lib' import Box\nfn first(box: Box<Int>) -> Int: box.first";

  /** The codes each module reports, by module key. */
  function reportedByModule(
    program: Program,
    keys: readonly string[],
  ): Record<string, readonly number[]> {
    return Object.fromEntries(
      keys.map((key) => [key, codesIn(diagnosedAt(program, key).diagnostics)]),
    );
  }

  /** The program of `lib` and `main`, entered from `roots` in that order, so asked in that order. */
  const enteredFrom = (roots: readonly string[]) =>
    programOf({ lib, main }, { roots, roles: stdRoles(), loaders: [stdlibLoader()] });

  it('reports a constraint where it is written, however the program was entered', () => {
    const libFirst = reportedByModule(enteredFrom(['lib', 'main']), ['lib', 'main']);
    const mainFirst = reportedByModule(enteredFrom(['main', 'lib']), ['main', 'lib']);
    const libAlone = reportedByModule(enteredFrom(['lib']), ['lib']);
    expect(libFirst).toEqual(mainFirst);
    expect(libFirst.lib).toEqual(libAlone.lib);
    expect(libAlone.lib).toEqual([checkerDiagnostics.notConforming.code]);
  });
});

describe('a cycle growing through defaults of two modules', () => {
  const files = {
    built: [
      "from '/pkg/building' import Building",
      'struct Built<T>:',
      '  f = build<T>()',
      'fn build<T>() -> Building<(T,)>?: none',
    ].join('\n'),
    building: [
      "from '/pkg/built' import Built",
      'struct Building<U>:',
      '  g = making<U>()',
      'fn making<U>() -> Built<U>?: none',
    ].join('\n'),
  };
  /** `key` beside the codes of `diagnostics`, so a failure names the module. */
  const keyedCodes = (key: string, diagnostics: ModuleDiagnostics['diagnostics'] | undefined) =>
    [key, diagnostics && codesIn(diagnostics)] as const;

  it('is reported at each field, whichever module is diagnosed, alone or with the other', () => {
    const expanding = [checkerDiagnostics.expandingType.code];
    const whole = diagnose(stdProgramOf(files));
    for (const key of ['built', 'building']) {
      const alone = diagnoseModule(stdProgramOf(files), idOf(key)).diagnostics;
      expect(keyedCodes(key, alone)).toEqual([key, expanding]);
      expect(keyedCodes(key, whole.get(idOf(key))?.diagnostics)).toEqual([key, expanding]);
    }
  });
});

describe('one module diagnosed alone', () => {
  /** Asks each case's module alone, before `diagnose` asks the rest of the program. */
  const askedOneByOne: Prepare = (program, module) => {
    diagnoseModule(program, module);
  };
  const byChapter = Map.groupBy(sampledByChapter(invalidPrograms), ({ chapter }) => chapter);

  // Each chapter's sample of the corpus is one batch, so the std modules are checked once per
  // chapter, not per case: what's held is the coordinator's, which any case shows. The cases are
  // loaded and asked one by one in reverse, so each case's module is diagnosed before the cases
  // loaded ahead of it are; a difference fails the case, whichever order caused it. That a
  // checker's answers don't hang on the std modules' being checked first is the order sweep's
  // (checker/order.sweep.ts), which asks them in random orders.
  it.each([...byChapter])(
    'reports in each case of %s what diagnosing every module does',
    (_, files) => {
      const keys = files.map(({ name }) => moduleKeyOf(name));
      const whole = batchOf(conformanceModules, keys);
      const alone = batchOf(conformanceModules, keys.toReversed());
      const diagnosticsBy = (batch: Batch, prepare?: Prepare) =>
        Object.fromEntries(keys.map((key) => [key, batch.diagnostics(key, prepare).diagnostics]));
      expect(diagnosticsBy(alone, askedOneByOne)).toEqual(diagnosticsBy(whole));
    },
  );
});

describe('compileProgram', () => {
  const noMain = stdProgramOf({ main: 'fn add(a: Int, b: Int) -> Int: a + b' });

  it('builds named starts of a program with no main, which needs none', () => {
    expect(compileProgram(noMain, idOf('main'), { starts: ['add'] })).toMatchObject({
      kind: 'compiled',
      definition: {
        starts: [expect.objectContaining({ key: '/pkg/main.add(Int, Int)' })],
        purpose: { kind: 'program' },
      },
    });
  });

  it('starts a constant lambda taken as its declared function type, as any constant lambda', () => {
    const typed = stdProgramOf({ main: 'const handle: live async fn(Int) -> Int = fn(n): n' });
    expect(compileProgram(typed, idOf('main'), { starts: ['handle'] })).toMatchObject({
      kind: 'compiled',
      definition: { starts: [expect.objectContaining({ key: '/pkg/main.handle(Int)' })] },
    });
  });

  it('starts ista code as calls into a context, anything else as runs of their own (§17.3)', () => {
    const marks = stdProgramOf({
      main: [
        "from '/std/inbox' import Inbox",
        'ista const box = Inbox.create<Int>()',
        'ista fn deliver(n: Int): box.send(n)',
        'ista async fn next() -> Int: await box.receive()',
        'const later: ista async fn(Int) -> Int = fn(n): n',
        'live async fn fetch(n: Int) -> Int: n',
        'fn add(a: Int, b: Int) -> Int: a + b',
      ].join('\n'),
    });
    const built = compileProgram(marks, idOf('main'), {
      starts: ['deliver', 'next', 'later', 'fetch', 'add'],
    });
    const runs =
      built.kind === 'compiled' ? built.definition.starts.map((s) => [s.key, s.runs]) : [];
    expect(runs).toEqual([
      ['/pkg/main.add(Int, Int)', 'run'],
      ['/pkg/main.deliver(Int)', 'context'],
      ['/pkg/main.fetch(Int)', 'run'],
      ['/pkg/main.later(Int)', 'context'],
      ['/pkg/main.next()', 'context'],
    ]);
  });

  it('builds a program with no main whole, saying it has none, which only a run needs', () => {
    expect(compileProgram(noMain, idOf('main'))).toMatchObject({
      kind: 'compiled',
      main: undefined,
    });
  });

  it("takes no unmarked 'async fn main()' for main: it is generic over its mark (§9.2)", () => {
    const unmarked = stdProgramOf({ main: 'async fn main() -> Int: 1' });
    expect(compileProgram(unmarked, idOf('main'))).toMatchObject({ main: undefined });
  });

  it("names an unmarked async head's implicit mark as its code's, `async` (§9.2)", () => {
    const { diagnostics } = diagnosedMain([
      'live fn liveOnly() -> Int: 1',
      'async fn callsLive() -> Int: liveOnly()',
    ]);
    const messages = diagnostics.map(({ message }) => message);
    expect(messages).toEqual(["async code calls nothing live: 'liveOnly' is live (§9.1)."]);
  });
});
