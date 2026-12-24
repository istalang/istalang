/**
 * A program lowered after others over its std, taking over the std's entries they kept
 * (std-lowering.ts), lowers to the Definition it lowers to with nothing kept, byte for byte,
 * whichever programs came before it and in whatever order: a program build and a test build alike.
 * The corpus sweep holds every corpus program to the same (test/sweep/checks/compile-order.ts).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { programRunning } from '../../../../../test/main-runs.test-kit.ts';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import { definitionBytes, encodeDefinition } from '../../../../definition/definition.ts';
import { contentHash } from '../../../../definition/formats/binary-format.ts';
import { isError } from '../../../../foundation/diagnostics/diagnostic.ts';
import { languageModules } from '../../../../foundation/language/well-known/index.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { bindProgram } from '../../../binder/bind.ts';
import type { Checker } from '../../../checker/check.ts';
import { checkProgram } from '../../../checker/wiring/program/program-checking.ts';
import { diagnose, mainOf, suitesOf } from '../../../compile.ts';
import { blockUnder } from '../../../parser/parse.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { lowerStarts, lowerTests } from '../../lower.ts';
import { lowerSideProgram } from '../../synthesized/side-programs/side-lowering.ts';
import { rootInstance } from '../instances/index.ts';
import { StdLowering } from './std-lowering.ts';

const jsonImport = "from '/std/json' import * as json";

/** Programs reaching different parts of the std, each lowered by `build`. */
const programs = [
  {
    name: 'generic instances over the std and over its own types',
    files: {
      main: programRunning(
        'Int',
        [
          'const sums = [Money{cents: 1}, Money{cents: 2}].map(fn(m: Money) -> Int: m.cents)',
          'const named: Map<String, Int> = ["a": 1]',
          'sums[0] + (named.get("a") ?? 0) + [1, 2].filter(fn(n: Int) -> Bool: n > 1).length()',
        ].join('\n'),
        'struct Money:\n  cents: Int',
      ),
    },
  },
  {
    name: 'closures compared, a union and an optional',
    files: {
      main: programRunning(
        'Int',
        [
          'const pick: Int | String = "a"',
          'const maybe: Int? = none',
          'if made(1) == made([1]) and pick is String:',
          '  return maybe ?? 2',
          '0',
        ].join('\n'),
        'fn made<T>(x: T) -> fn() -> Int: fn() -> Int: 1',
      ),
    },
  },
  {
    name: 'a delegated job, which reaches the job server',
    files: {
      main: programRunning('Int', 'await runtime.delegate(fn() -> Int: 4)'),
    },
  },
  {
    name: 'a std generic at an optional',
    files: {
      main: programRunning('Int', parsed('String?'), jsonImport),
    },
  },
  {
    name: 'a std generic at an optional of a type parameter, instantiated at an optional',
    files: {
      main: programRunning(
        'Int',
        'decoded<String?>()',
        jsonImport,
        blockUnder('fn decoded<T: json.Decodable>() -> Int:', parsed('T?')),
      ),
    },
  },
  {
    name: 'a test module, lowered as a test build',
    files: {
      'main.test.ista': [
        "from '/std/testing' import Suite, Test, test, assertEq",
        '@Suite{"sums"}',
        'fn sums() -> Array<Test>: [',
        '  test("adds", fn(): assertEq([1, 2].map(fn(n: Int) -> Int: n + 1)[0], 2)),',
        ']',
      ].join('\n'),
    },
  },
  {
    name: 'a test module calling a std generic std code calls at a heap type, mocking nothing',
    files: { 'main.test.ista': flatMapTests('    _ = 0') },
  },
  {
    name: 'a test module mocking that std generic',
    files: {
      'main.test.ista': flatMapTests(
        '    const mockMap = mock(map<Int, Array<String>, Never>, fn(xs: Array<Int>, f: fn(Int) -> Array<String>) -> Array<Array<String>>: [["m"]])',
      ),
    },
  },
] as const;

/** A test of `flatMap`, which the std's own code makes a `map` at a heap type of; `before` first. */
function flatMapTests(before: string): string {
  return [
    "from '/std/testing' import Suite, Test, test, assert, mock",
    '@Suite{"flat"}',
    'fn flat() -> Array<Test>: [',
    '  test("maps", fn(): {',
    before,
    '    assert([1].flatMap(fn(n: Int) -> Array<String>: [String(n)]).length() == 1)',
    '  }),',
    ']',
  ].join('\n');
}

/** A body parsing `"null"` as a `type`, through the std's `json.parse`. */
function parsed(type: string): string {
  return `match json.parse<${type}>("null"):\n  case Ok(_): 1\n  case Err(_): 0`;
}

type Subject = (typeof programs)[number];

/** Each subject's checker, made once; throws where its program has an error. */
const checkers = new Map<Subject, Checker>();

function checkerOf(subject: Subject): Checker {
  return memo(checkers, subject, () => {
    const program = stdProgramOf(subject.files);
    const checker = checkProgram(program);
    const errors = [...diagnose(program).values()].flatMap(({ diagnostics }) =>
      diagnostics.filter(isError).map(({ message }) => message),
    );
    if (errors.length > 0) {
      throw new Error(`${subject.name} doesn't compile: ${errors.join('; ')}`);
    }
    return checker;
  });
}

/** `subject` lowered, taking over what `std` kept, its Definition's hash. */
function loweredHash(subject: Subject, std: StdLowering): string {
  const checker = checkerOf(subject);
  const { program } = checker;
  const main = 'main' in subject.files ? mainOf(program, idOf('main')) : undefined;
  const definition =
    main === undefined
      ? lowerTests(checker, suitesOf(program, checker), { std })
      : lowerStarts(checker, main, { std }).definition;
  return encodeDefinition(definition).hash;
}

/** Each subject lowered with nothing kept. */
const coldHashes = new Map<Subject, string>();

describe('a program lowered after others over its std', () => {
  it('lowers to what it lowers to with nothing kept, whatever came before it', {
    timeout: longTestTimeout,
  }, () => {
    fc.assert(
      fc.property(
        fc.shuffledSubarray([...programs], { minLength: 2 }),
        fc.integer({ min: 1, max: 2 }),
        (order, times) => {
          const std = new StdLowering();
          const lowered = order.flatMap((each) => Array.from({ length: times }, () => each));
          for (const subject of lowered) {
            const cold = memo(coldHashes, subject, () => loweredHash(subject, new StdLowering()));
            expect(loweredHash(subject, std)).toBe(cold);
          }
        },
      ),
      { numRuns: 6 },
    );
  });

  it('lowers a witness its generic code chose as the one its instantiation chooses, after it', {
    timeout: longTestTimeout,
  }, () => {
    // `T?`'s `Optional.fromJson<T>` at a `String?` `T` is `String?`'s: `Optional.fromJson<String>`.
    const [concrete, generic] = programs.filter(({ name }) =>
      name.startsWith('a std generic at'),
    ) as [Subject, Subject];
    const std = new StdLowering();
    loweredHash(concrete, std);
    expect(loweredHash(generic, std)).toBe(loweredHash(generic, new StdLowering()));
  });

  it("lowers a test build mocking a std generic as with nothing kept, after one that doesn't mock it", {
    timeout: longTestTimeout,
  }, () => {
    const [unmocked, mocked] = programs.slice(-2) as [Subject, Subject];
    const std = new StdLowering();
    loweredHash(unmocked, std);
    expect(loweredHash(mocked, std)).toBe(loweredHash(mocked, new StdLowering()));
  });

  it("lowers a side program's call as with nothing kept, after one of a std function", {
    timeout: longTestTimeout,
  }, () => {
    const checker = checkProgram(stdProgramOf({ main: 'fn answer() -> Int: 42' }));
    const answer = bindProgram(checker.program).exportsOf(idOf('main')).get('answer');
    const [ofStd] = checker.languageFunctions(languageModules.prelude, '_trace');
    const [ofProgram] = answer?.kind === 'functions' ? answer.overloads : [];
    if (ofStd === undefined || ofProgram === undefined) {
      throw new Error('A function to call is missing.');
    }
    const std = new StdLowering();
    sideCallHash(checker, ofStd, std);
    expect(sideCallHash(checker, ofProgram, std)).toBe(
      sideCallHash(checker, ofProgram, new StdLowering()),
    );
  });
});

/** The side program calling `declaration`, which takes nothing, its Definition's hash. */
function sideCallHash(
  checker: Checker,
  declaration: FunctionDeclaration,
  std: StdLowering,
): string {
  const instance = rootInstance(checker, declaration);
  const callee = { kind: 'function', instance, binding: [] } as const;
  const { program } = lowerSideProgram(
    checker,
    () => ({ anchor: declaration, calls: [{ callee, arguments: [], reads: 'value' }] }),
    { std },
  );
  return contentHash(definitionBytes(program.definition));
}
