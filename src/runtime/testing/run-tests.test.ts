/**
 * The runner's reports (§18): titles and marks, `only` and the filter, a suite listing other tests
 * or panicking, and how a test fails. Tests a passing suite can state are conformance suites
 * (test/conformance/18-testing/); mocks failing a test have their own file (mocks.test.ts).
 */

import { describe, expect, it } from 'vitest';
import { outcomesOf, reportsOf, testModule } from './testing.test-kit.ts';

/** A uuid and an integer a test drew, as its failure message gives them. */
const uuidAndInteger = /^[\da-f-]{36} \d+$/u;

/** How a test reaching a job no runtime serves fails: where it waits, and why. */
const unservedJob =
  /^The test waits on nothing that can wake it: .*test at \/pkg\/main\.test\.ista:\d+:30, test at job \(\/std\/runtime:\d+:\d+\)\. A job runtime\.delegate queued waits for a runtime to serve it, which a test has none of: mock the ista function delegating it\.$/u;

describe('the runner', () => {
  it('reports each test under its full title, as passed, failed or skipped', async () => {
    const source = testModule(`
ista async fn passes():
  ()

ista async fn fails() -> Unit:
  panic("on purpose")

@Suite{"first"}
fn first() -> Array<Test>: [
  test("passes", passes),
  group("group", [test("fails", fails)]),
  skip(test("skipped", fails)),
]

@Suite{"second"}
fn second() -> Array<Test>: [skip(group("all", [test("inherits", fails)]))]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual([
      'first › passes: passed',
      'first › group › fails: failed: on purpose',
      'first › skipped: skipped',
      'second › all › inherits: skipped',
    ]);
  });

  it('runs only the focused tests when any is, and only those a filter names', async () => {
    const source = testModule(`
ista async fn passes():
  ()

@Suite{"one"}
fn one() -> Array<Test>: [test("a", passes), only(test("b", passes))]

@Suite{"two"}
fn two() -> Array<Test>: [only(group("g", [test("c", passes)])), test("d", passes)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual([
      'one › a: skipped',
      'one › b: passed',
      'two › g › c: passed',
      'two › d: skipped',
    ]);
    expect(outcomesOf(await reportsOf(source, { filter: 'g ›' }))).toEqual(['two › g › c: passed']);
  });

  it('skips a test skip marks, whatever only marks, and at whatever level', async () => {
    const source = testModule(`
ista async fn passes():
  ()

@Suite{"marks"}
fn marks() -> Array<Test>: [
  only(skip(test("only over skip", passes))),
  skip(only(test("skip over only", passes))),
  only(group("g", [skip(test("skip inside only", passes)), test("focused", passes)])),
]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual([
      'marks › only over skip: skipped',
      'marks › skip over only: skipped',
      'marks › g › skip inside only: skipped',
      'marks › g › focused: passed',
    ]);
  });

  it('fails a test whose suite lists other tests in its instance than it listed before', async () => {
    const source = testModule(`
ista async fn passes():
  ()

fn title() -> String: "at " + time.now().value

@Suite{"changing"}
fn changing() -> Array<Test>: [test(title(), passes)]
`);
    const [report] = await reportsOf(source, { tick: (before) => before + 1n });
    expect(report?.outcome).toMatchObject({ kind: 'failed' });
    expect((await reportsOf(source))[0]?.outcome).toEqual({ kind: 'passed' });
  });

  it('reports a suite that panics while listing as one failed test', async () => {
    const source = testModule(`
fn broken() -> Array<Test>: panic("no tests")

@Suite{"broken"}
fn suite() -> Array<Test>: broken()
`);
    expect(outcomesOf(await reportsOf(source))).toEqual(['broken: failed: no tests']);
  });

  it('draws the same random values on every run of a test, from a seed its full title makes', async () => {
    const source = testModule(`
import * as random from '/std/random'

ista async fn draws() -> Unit:
  panic(random.uuid() + " " + random.integer(0..1000000))

@Suite{"seeded"}
fn suite() -> Array<Test>: [test("draws", draws), test("other", draws)]
`);
    const drawnOnce = async () =>
      (await reportsOf(source)).map(({ outcome }) =>
        outcome.kind === 'failed' ? outcome.message : outcome.kind,
      );
    const drawn = await drawnOnce();
    expect(await drawnOnce()).toEqual(drawn);
    expect(drawn[0]).toMatch(uuidAndInteger);
    expect(drawn[0]).not.toBe(drawn[1]);
  });
});

describe('spawned instances', () => {
  it('fail the test at once when one panics, naming the instance', async () => {
    const source = testModule(`
ista async fn breaks() -> Unit:
  panic("broken")

ista async fn starts():
  spawn breaks()
  await time.delay(1s)

@Suite{"panics"}
fn panics() -> Array<Test>: [test("starts", starts)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual([
      'panics › starts: failed: Instance test/1 panicked: broken',
    ]);
  });
});

describe('a failing test', () => {
  it('fails on an extern no mock replaces, on waiting forever, and on waiting past its timeout', async () => {
    const source = testModule(`
extern fn charge(amount: Int) -> String

ista async fn unmocked():
  _ = charge(1)

ista async fn forever():
  _ = await Slot.create<Int>().take()

ista async fn tooLong():
  await time.delay(10s)

@Suite{"failing"}
fn failing() -> Array<Test>: [test("unmocked", unmocked), test("forever", forever), test("long", tooLong)]
`);
    const messages = (await reportsOf(source, { timeout: 1000n })).map(({ outcome }) =>
      outcome.kind === 'failed' ? outcome.message : outcome.kind,
    );
    expect(messages[0]).toContain('No mock replaces /pkg/main.test.ista.charge');
    expect(messages[1]).toContain('The test waits on nothing that can wake it: test at');
    expect(messages[2]).toContain('The test waits past its timeout: test at');
  });

  it('fails on a job it delegates, which no runtime serves in a test, saying where and why', async () => {
    const source = testModule(`
import * as runtime from '/std/runtime'
extern live fn charge(id: String) -> Int

ista async fn pays() -> Int: await runtime.delegate charge("o1")

ista async fn paid():
  assertEq(await pays(), 1)

@Suite{"jobs"}
fn suite() -> Array<Test>: [test("pays", paid)]
`);
    const [report] = await reportsOf(source, { timeout: 1000n });
    expect(report?.outcome).toMatchObject({
      kind: 'failed',
      message: expect.stringMatching(unservedJob),
    });
  });
});
