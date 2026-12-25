/**
 * An example does what its fence says, or is refused with why: each form against the code it may
 * hold, on a setup and without one, and an `error` example against the one mistake it promises.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../compiler/checker/diagnostics/index.ts';
import { parserDiagnostics } from '../compiler/parser/diagnostics.ts';
import { checkExamples, reportOf } from './index.ts';

const functions = `fn plain() -> Int: 1
ista async fn durable() -> Int: 2
live async fn streamed() -> Int: 3
live fn tick(): ()
`;

const { kindsMeet, letNeverReassigned, noFunctionNamed } = checkerDiagnostics;

/** `code` checked on `setup`, as the one example of a page, its fence reading `words`. */
function checkedAlone(words: string, code: string, setup = '') {
  const [found, ...others] = checkExamples(`\`\`\`ista${words}\n${code}\n\`\`\``, setup);
  if (found === undefined || others.length > 0) {
    throw new Error('The page holds no one example.');
  }
  return found;
}

/** What checking that example gives. */
function checked(words: string, code: string, setup = '') {
  const { diagnostics, refusal } = checkedAlone(words, code, setup);
  return {
    isRefused: refusal !== undefined,
    reported: diagnostics.map((each) => [each.code, code.slice(each.span.start, each.span.end)]),
  };
}

const clean = { isRefused: false, reported: [] };

describe("a constant's call", () => {
  it('runs as a build runs it, in an example and in what it stands on', () => {
    const twice = 'fn twice(n: Int) -> Int: n * 2\n';
    expect(checked('', `${twice}const four = twice(2)`)).toEqual(clean);
    expect(checked(' statements', '_ = four', `${twice}const four = twice(2)\n`)).toEqual(clean);
  });

  it('reports what the call does wrong, as a build does', () => {
    const { constantCallPanicked } = checkerDiagnostics;
    const code = 'fn pick(n: Int) -> Int: [1][n]\nconst lost = pick(3)';
    expect(checkedAlone(` error ${constantCallPanicked.code}`, code).refusal).toBeUndefined();
  });
});

describe('an example titled as a test module', () => {
  it('may import testing, which no other may', () => {
    const code = "from '/std/testing' import assert\n\nfn check(): assert(true)";
    expect(checked(' title="purchase.test.ista"', code)).toEqual(clean);
    expect(checked(' title="purchase.ista"', code).isRefused).toBe(true);
  });
});

describe('statements', () => {
  it('may call plain and ista functions, and live ones where they are live', () => {
    const durable = 'const a = plain()\nconst b = await durable()\n\na + b';
    const live = 'plain() + (await streamed())';
    expect(checked(' statements', durable, functions)).toEqual(clean);
    expect(checked(' statements live', live, functions)).toEqual(clean);
    expect(checked(' statements', live, functions)).toEqual({
      isRefused: true,
      reported: expect.arrayContaining([[kindsMeet.code, 'streamed()']]),
    });
    expect(checked(' statements live', durable, functions)).toEqual({
      isRefused: true,
      reported: expect.arrayContaining([[kindsMeet.code, 'durable()']]),
    });
  });

  it('are refused for a misspelled name, reported where it stands in them', () => {
    const code = 'const a = plain()\nif a > 0:\n  a + plian()';
    expect(checked(' statements', code, functions)).toEqual({
      isRefused: true,
      reported: [[noFunctionNamed.code, 'plian()']],
    });
  });

  it('are refused for a warning, which a reader copying them would meet', () => {
    expect(checked(' statements', 'let a = 1\na')).toEqual({
      isRefused: true,
      reported: [[letNeverReassigned.code, 'a']],
    });
  });
});

describe('an error example', () => {
  it('is accepted when its every problem is the one it names', () => {
    expect(checked(` statements error ${noFunctionNamed.code}`, 'plian()', functions)).toEqual({
      isRefused: false,
      reported: [[noFunctionNamed.code, 'plian()']],
    });
  });

  it.each([
    ['checks clean', kindsMeet, 'plain()'],
    ['fails with another code alone', kindsMeet, 'plian()'],
    ['fails with another code beside its own', kindsMeet, 'tick()\nplian()'],
    ['is only warned of', letNeverReassigned, 'let a = 1\na'],
  ])('is refused when it %s', (_, { code }, statements) => {
    expect(checked(` statements error ${code}`, statements, functions).isRefused).toBe(true);
    expect(checked(` statements error ${kindsMeet.code}`, 'tick()', functions).isRefused).toBe(
      false,
    );
  });

  it('may be a whole module, broken in its syntax too', () => {
    const { code } = parserDiagnostics.topLevelStatement;
    expect(checked(` error ${code}`, 'log("hi")').isRefused).toBe(false);
  });
});

describe('a whole module', () => {
  const setup = `from '/std/time' import * as time

struct Order { id: String }

fn total(order: Order) -> Int: order.id.length()
`;

  it('sees its setup, imports included', () => {
    expect(checked('', 'fn due(order: Order): (total(order), time.now())', setup)).toEqual(clean);
  });

  it('takes the place of what it declares or imports itself in its setup', () => {
    const code = `from '/std/time' import * as time

struct Order { id: String, placed: time.Time }

fn age(order: Order): time.now() - order.placed`;
    expect(checked('', code, setup)).toEqual(clean);
  });

  it.each([
    [
      'only the name an import shows',
      "from '/std/time' import Duration, Time # both\nfn at(t: Time): t\n",
      "from '/std/time' import Duration\n\nfn wait(d: Duration): d",
    ],
    [
      'only the overload it declares again',
      'struct A\nstruct B\nfn total(self: A): 1\nfn total(self: B): "b"\n',
      'fn total(self: B): 2\n\nfn sum(a: A, b: B) -> Int: a.total() + b.total()',
    ],
    [
      'a destructuring by its names',
      'const (a, b) = (3, 4)\nconst c = 5\n',
      'const a = 1\nconst b = 2\n\nfn sum() -> Int: a + b + c',
    ],
    [
      'an import by a declaration',
      "from '/std/time' import now as time\nfn f(): time\n",
      'fn time() -> Int: 1',
    ],
  ])('replaces %s, and leaves the rest of its setup', (_, beside, code) => {
    expect(checked('', code, beside)).toEqual(clean);
  });

  it("is never completed by its setup's first lines", () => {
    expect(checked('', 'fn f() -> Int:', '  1\n').isRefused).toBe(true);
    expect(checked('', 'const f =', 'fn g() -> Int: 1\n').isRefused).toBe(true);
  });

  it("is refused for a clash of its setup's own", () => {
    expect(checked('', 'fn f(): 1', 'struct A\nstruct A\n').isRefused).toBe(true);
  });

  it("is refused for its setup's problem, named by its line", () => {
    const { refusal } = checkedAlone('', 'fn f(): 1', 'fn g(): 1\nfn h(): missing()\n');
    expect(refusal).toContain(`line 2, error ${noFunctionNamed.code}`);
  });
});

it("reports as `ista check` does, under the file's name an example is titled by", () => {
  const report = (words: string) => reportOf(checkedAlone(words, 'missing'));
  expect(report(' statements error 4000 title="app.ista"')).toBe(
    "app.ista:1:1: error 4000: 'missing' is not declared.\n 1 | missing\n   | ^^^^^^^",
  );
  expect(report(' statements error 4000')).toContain('example.ista:1:1: ');
});

it('refuses a fragment and omitted code, which nothing checks', () => {
  expect(checked(' fragment', 'x').isRefused).toBe(true);
  expect(checked(' statements', 'const a = …').isRefused).toBe(true);
});
