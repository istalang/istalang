/**
 * Running a program's tests (§18): the runner's reports, spawned instances and the waits on them,
 * handles, and how a test fails. Mocks have their own file (mocks.test.ts).
 */

import { describe, expect, it } from 'vitest';
import { outcomesOf, reportsOf, testModule } from './testing.test-kit.ts';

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

  it('allows a suite to build a test with a short form, running the call only when the test runs (§6.5, §18)', async () => {
    const source = testModule(`
ista async fn checkSum(a: Int, b: Int, expected: Int):
  assertEq(a + b, expected)

@Suite{"deferred"}
ista fn suite() -> Array<Test>: [
  test("adds") checkSum(1, 2, 3),
]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual(['deferred › adds: passed']);
  });
});

describe('spawned instances', () => {
  it('are watched through idle, reaches, waitingAt, state and result', async () => {
    const source = testModule(`
ista async fn sleeper(days: Int) -> String:
  @Waypoint{"sleeping"}
  await time.delay(Duration{value: days * 1000})
  "woke"

ista async fn watched():
  const started = spawn sleeper(2)
  assert(started.state() is Running)
  await started.idle()
  assert(started.state() is Waiting)
  assertEq(started.waitingAt(), ["sleeping"])
  await started.reaches("sleeping")
  assertEq(await started.result(), Ok("woke"))
  assert(started.state() is Finished)

@Suite{"watches"}
fn watches() -> Array<Test>: [test("watched", watched)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual(['watches › watched: passed']);
  });

  it("aren't idle while a segment of theirs calls the test's mocks", async () => {
    const source = testModule(`
fn first() -> Int: 1
fn second() -> Int: 2

ista async fn wakesAndCalls():
  await time.delay(1s)
  _ = first()
  _ = second()
  await time.delay(1s)

ista async fn idleAfterCalls():
  const clock = FakeClock{start: Time{value: 0}}
  const mockNow = mock(time.now, clock.now)
  const mockAt = mock(time.at, clock.at)
  const mockFirst = mock(first, fn(): 10)
  const seconds = mock(second, fn(): 20)
  const started = spawn wakesAndCalls()
  await started.idle()
  clock.advance(1s)
  await started.idle()
  assertEq(seconds.calls().length(), 1)

@Suite{"idle"}
fn suite() -> Array<Test>: [test("after calls", idleAfterCalls)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual(['idle › after calls: passed']);
  });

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

  it('fail no test with a panic some instance waits for, which reads it as an Err', async () => {
    const source = testModule(`
ista async fn breaks() -> Int:
  panic("broken")

ista async fn awaited():
  const outcome = await (spawn breaks()).result()
  assert(outcome is Err(error) and error.message == "broken" and error.code == "panic")

@Suite{"awaited"}
fn awaitedPanics() -> Array<Test>: [test("awaited", awaited)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual(['awaited › awaited: passed']);
  });

  it('run each segment twice before committing it with spawnCrashingEveryAwait', async () => {
    const source = testModule(`
extern fn effect(n: Int) -> Int

ista async fn twice() -> Int:
  const n = effect(1)
  await time.delay(1s)
  n

ista async fn crashing():
  const effects = mock(effect, fn(n: Int): n)
  _ = await testing.spawnCrashingEveryAwait(twice).result()
  assertEq(effects.calls().length(), 2)

@Suite{"crash"}
fn crash() -> Array<Test>: [test("crashing", crashing)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual(['crash › crashing: passed']);
  });
});

describe('handles', () => {
  it('equal no other, and come back the same through a mock a spawned instance calls', async () => {
    const source = testModule(`
extern sendable struct Queue
extern fn open() -> Queue
extern fn name(queue: Queue) -> String

ista async fn opens() -> String:
  name(open())

ista async fn handles():
  const queue = handle<Queue>()
  assert(queue != handle<Queue>())
  const mockOpen = mock(open, fn(): queue)
  const mockName = mock(name, fn(given: Queue): if given == queue: "same" else: "other")
  assertEq(await (spawn opens()).result(), Ok("same"))

@Suite{"handles"}
fn suite() -> Array<Test>: [test("handles", handles)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual(['handles › handles: passed']);
  });
});

describe("a host type's dispose", () => {
  it('does nothing unless a mock replaces it, and reaches the mock when one does', async () => {
    const source = testModule(`
extern shared struct Queue
extern fn dispose(self: Queue)
extern fn open() -> Queue
ista async fn openAsync() -> Queue:
  open()

ista async fn opensAndLets() -> Unit:
  const opened = open()
  drop opened

ista async fn unmockedDispose():
  const queue = handle<Queue>()
  const mockOpen = mock(open, fn(): queue)
  _ = await (spawn opensAndLets()).result()

ista async fn mockedDispose():
  const queue = handle<Queue>()
  const mockOpen = mock(open, fn(): queue)
  const mockOpenAsync = mock(openAsync, async fn() -> Queue: {
    await time.delay(1ms)
    queue
  })
  const disposed = mock(dispose, fn(given: Queue): ())
  const opened = open()
  drop opened
  const received = await openAsync()
  drop received
  _ = await (spawn opensAndLets()).result()
  assert(disposed.calls() == [queue, queue, queue])

@Suite{"disposal"}
fn suite() -> Array<Test>: [test("unmocked", unmockedDispose), test("mocked", mockedDispose)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual([
      'disposal › unmocked: passed',
      'disposal › mocked: passed',
    ]);
  });

  it('runs once, in the instance owning the value, never in the test that answered with it', async () => {
    const source = testModule(`
extern shared struct Sent
extern fn dispose(self: Sent)
extern fn post(n: Int) -> Sent

ista async fn posts() -> Unit:
  const firstPost = post(1)
  const secondPost = post(2)

ista async fn handedOut():
  const mockPost = mock(post, fn(n: Int): handle<Sent>())
  const disposed = mock(dispose, fn(given: Sent): ())
  _ = await (spawn posts()).result()
  assertEq(disposed.calls().length(), 2)

@Suite{"ownership"}
fn suite() -> Array<Test>: [test("handed out", handedOut)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual(['ownership › handed out: passed']);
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

  it('passes a test whose job loses a select, which withdraws it before any runtime serves it', async () => {
    const source = testModule(`
import * as runtime from '/std/runtime'
extern live async fn receiveVerdict(id: String) -> String

ista async fn approve(id: String) -> String:
  await select:
    case runtime.delegate receiveVerdict(id) as v:
      v
    case time.delay(5d):
      "expired"

ista async fn unmockedReceive(clock: FakeClock):
  const t = spawn approve("p1")
  await t.idle()
  clock.advance(5d)
  assertEq(await t.result(), Ok("expired"))

@Suite{"jobs in select"}
ista fn suite() -> Array<Test>: [test("unmocked in select", testing.withClock, unmockedReceive)]
`);
    const [report] = await reportsOf(source, { timeout: 1000n });
    expect(report?.outcome).toMatchObject({ kind: 'passed' });
  });
});
