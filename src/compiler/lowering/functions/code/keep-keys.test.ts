/**
 * What a `park` stands at and keeps, by key (keep-keys.ts): the same in a debug and a release
 * build, however the module is formatted, and whatever is written above the function.
 */

import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Definition } from '../../../../definition/tables/index.ts';
import { validationIssues } from '../../../../definition/validation/index.ts';
import { formatTextWithin } from '../../../../formatter/format.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { checkProgram } from '../../../checker/wiring/program/program-checking.ts';
import { mainOf, suitesOf } from '../../../compile.ts';
import { optimize } from '../../../optimizer/index.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { lowerStarts, lowerTests } from '../../lower.ts';

const programs = [
  'test/conformance/06-functions/04-function-types-and-closures/one-function-type.ista',
  'test/conformance/09-marks/02-mark-parameters/unmarked-async-heads.ista',
  'test/conformance/12-errors-and-panics/00-errors-and-panics/propagate-in-closure.ista',
  'test/conformance/06-functions/04-function-types-and-closures/converted-function-equality.ista',
].map((path) => readFileSync(path, 'utf8'));

/** The tests of the suites `text` declares, lowered as lowering writes them. */
function loweredTests(text: string): Definition {
  const program = stdProgramOf({ main: text });
  const checker = checkProgram(program);
  return lowerTests(checker, suitesOf(program, checker));
}

/** The program `main` roots, lowered as lowering writes it. */
function lowered(main: string): Definition {
  const program = stdProgramOf({ main });
  const entry = mainOf(program, idOf('main'));
  if (entry === undefined) {
    throw new Error('No main.');
  }
  return lowerStarts(checkProgram(program), entry).definition;
}

/**
 * Each entry's parks, by its durable key's digest (a name labels it by offset): each park's site
 * and the keys of what it keeps.
 */
function parksOf(definition: Definition): Record<string, readonly string[]> {
  const parks: Record<string, string[]> = {};
  definition.functions.forEach((entry, index) => {
    if (entry.kind !== 'code') {
      return;
    }
    const key = String(definition.functionKeys[index] ?? index);
    const sites = entry.instructions.flatMap((each) =>
      each.kind === 'park'
        ? [
            `${each.site} keeps ${each.keeps
              .map(({ key: kept }) => kept)
              .toSorted()
              .join(' ')}`,
          ]
        : [],
    );
    if (sites.length > 0) {
      parks[key] = sites;
    }
  });
  return Object.fromEntries(
    Object.entries(parks).map(([name, each]) => [name, each.toSorted()] as const),
  );
}

/** A program waiting on a delegated host call beside a timer: a `select` of two waits. */
const selectOfDelegate = `
from '/std/runtime' import * as runtime
from '/std/time' import * as time
extern live async fn receiveVerdict(id: String) -> String
ista async fn approve(id: String) -> String:
  await select:
    case runtime.delegate receiveVerdict(id) as v:
      v
    case time.delay(5d):
      "expired"
live async fn main() -> String:
  await runtime.run(runtime.id()) approve("p")
`;

/** A function keeping `__caller`, the key the function reading it is passed, across an await. */
const callerAcrossAwait = `
from '/std/runtime' import * as runtime
ista async fn acrossAwaits() -> Bool:
  const before = __caller
  await runtime.commit()
  __caller == before and before != none
live async fn main() -> Bool:
  await runtime.run(runtime.id()) acrossAwaits()
`;

/** A suite whose test runs `selectOfDelegate`'s `approve`, an extern a test mocks (§18). */
const suiteOfDelegate = `
from '/std/testing' import * as testing, assertEq, Suite, Test, test
from '/std/runtime' import * as runtime
from '/std/time' import * as time
extern live async fn receiveVerdict(id: String) -> String
ista async fn approve(id: String) -> String:
  await select:
    case runtime.delegate receiveVerdict(id) as v:
      v
    case time.delay(5d):
      "expired"
ista async fn waits():
  assertEq(await approve("p"), "expired")
@Suite{"approval"}
ista fn suite() -> Array<Test>: [test("waits", waits)]
`;

/** A program parking at an await and then polling a future without waiting (`select … else`). */
const awaitThenPoll = `
from '/std/runtime' import * as runtime
from '/std/json' import Encodable, Decodable
struct Cancel:
  reason: String
extern sendable struct Queue<T: Sendable>
extern live async fn receive<T: Decodable>(self: Queue<T>) -> T
ista async fn next<T: Encodable & Decodable>(queue: Queue<T>) -> T:
  await runtime.delegate queue.receive()
extern fn cancels(purchaseId: String) -> Queue<Cancel>
ista async fn approve(cancel: Future<Cancel, Ista>) -> String:
  "approved"
ista async fn purchase(id: String) -> String:
  const cancel: Future<Cancel, Ista> = next(cancels(id))
  await approve(cancel)
  const cancelled: Bool = select:
    case cancel:
      true
    else:
      false
  "x"
live async fn main() -> String:
  await runtime.run(runtime.id()) purchase("a")
`;

describe('a park', () => {
  it('in a suite keeps exactly what its code needs, each by a key of its own', () => {
    const definition = loweredTests(suiteOfDelegate);
    expect(validationIssues(definition)).toEqual([]);
    expect(validationIssues(optimize(definition))).toEqual([]);
  });

  it.each<readonly [string, string]>([
    ['an await then a poll', awaitThenPoll],
    ['a select of a delegated call and a timer', selectOfDelegate],
    ['a caller key across an await', callerAcrossAwait],
    ...programs.map((text, at): readonly [string, string] => [
      `corpus program ${String(at)}`,
      text,
    ]),
  ])('keeps exactly what its code needs, each by a key of its own: %s', (_, text) => {
    const definition = lowered(text);
    expect(validationIssues(definition)).toEqual([]);
    expect(validationIssues(optimize(definition))).toEqual([]);
  });

  it.each(programs.map((text, at) => [at, text] as const))(
    'keeps the same keys optimized and not (program %i)',
    (_, text) => {
      const definition = lowered(text);
      expect(parksOf(optimize(definition))).toEqual(parksOf(definition));
    },
  );

  it('keeps the same keys however the module is formatted', () => {
    const [text = ''] = programs;
    const plain = parksOf(lowered(text));
    fc.assert(
      fc.property(fc.integer({ min: 20, max: 140 }), (width) => {
        const formatted = formatTextWithin(text, width);
        expect(parksOf(lowered(formatted ?? ''))).toEqual(plain);
      }),
      { numRuns: 3 },
    );
  });

  it('keeps the same keys whatever comments and blank lines are written inside its bodies', () => {
    const [, , text = ''] = programs;
    const inside = text.replaceAll(
      /^(?<indent> +)(?<head>const|match) /gmu,
      '$<indent># a comment\n\n$<indent>$<head> ',
    );
    expect(inside).not.toBe(text);
    const plain = parksOf(lowered(text));
    expect(Object.keys(plain).length).toBeGreaterThan(0);
    expect(parksOf(lowered(inside))).toEqual(plain);
  });

  it('keeps the same keys whatever is written above its function', () => {
    const [text = ''] = programs;
    const above = text.replace(
      '\nstruct Order',
      '\n# A function, and comments, written above.\nfn unrelated(x: Int) -> Int: x + 1\n\nstruct Order',
    );
    expect(above).not.toBe(text);
    expect(parksOf(lowered(above))).toEqual(parksOf(lowered(text)));
  });
});
