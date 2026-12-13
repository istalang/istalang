/**
 * Mocks in a test run (§18): what they replace, in the test and in every instance it spawns, how
 * long they hold, the calls they record, and that one test's mocks never reach the next.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../compiler/checker/diagnostics/index.ts';
import { outcomesOf, reportsOf, testModule } from './testing.test-kit.ts';

describe('mocks', () => {
  it('replace own, std and host functions, in the test and every instance it spawns or they spawn', async () => {
    const source = testModule(`
extern fn charge(amount: Int) -> String

fn greet() -> String: "hello"

ista async fn report() -> String:
  greet() + " " + charge(5) + " " + time.now().value

ista async fn child():
  _ = charge(7)

ista async fn parent() -> String:
  spawn child()
  await report()

ista async fn everywhere():
  const charged = mock(charge, fn(amount: Int): "charged " + amount)
  const mockGreet = mock(greet, fn(): "hi")
  const mockNow = mock(time.now, fn(): Time{value: 42})
  assertEq(await report(), "hi charged 5 42")
  assertEq(await (spawn parent()).result(), Ok("hi charged 5 42"))
  await time.delay(1s)
  assertEq(charged.calls(), [(5,), (5,), (7,)])

@Suite{"mocks"}
fn mocks() -> Array<Test>: [test("everywhere", everywhere)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual(['mocks › everywhere: passed']);
  });

  it("reach a spawned short form's call, not the function an instance starts with", async () => {
    const source = testModule(`
import * as runtime from '/std/runtime'

ista async fn greet(name: String) -> String: "hello " + name

ista async fn hello() -> String: "hello"

ista async fn spawned():
  const mockGreet = mock(greet, async fn(name: String): "hi " + name)
  const mockHello = mock(hello, async fn(): "hi")
  assertEq(await (spawn greet("ada")).result(), Ok("hi ada"))
  assertEq(await spawn(hello).result(), Ok("hello"))
  assertEq(await runtime.isolate(hello), Ok("hello"))

@Suite{"mocks"}
fn mocks() -> Array<Test>: [test("spawned", spawned)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual(['mocks › spawned: passed']);
  });

  it('replace a generic function named with its type arguments, at that instantiation', async () => {
    const source = testModule(`
fn listed<T>(value: T) -> Array<T>: [value]

ista async fn typed():
  const mockListed = mock(listed<Int>, fn(value: Int): [value + 1])
  assertEq(listed(1), [2])
  assertEq(listed("a"), ["a"])

@Suite{"mocks"}
fn mocks() -> Array<Test>: [test("typed", typed)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual(['mocks › typed: passed']);
  });

  it('are released with their holder, the newest reaching calls, and record each call as a tuple', async () => {
    const source = testModule(`
fn greet() -> String: "hello"
fn one(a: Int) -> Int: a
fn two(a: Int, b: String) -> Int: a

ista async fn released():
  const mockGreet = mock(greet, fn(): "outer")
  const inner = mock(greet, fn(): "inner")
  assertEq(greet(), "inner")
  drop inner
  assertEq(greet(), "outer")

ista async fn recorded():
  const nothing = mock(greet, fn(): "x")
  const single = mock(one, fn(a: Int): a)
  const pair = mock(two, fn(a: Int, b: String): a)
  _ = greet()
  _ = one(1)
  _ = two(2, "b")
  assertEq(nothing.calls(), [()])
  assertEq(single.calls(), [(1,)])
  assertEq(pair.calls(), [(2, "b")])

@Suite{"holders"}
fn holders() -> Array<Test>: [test("released", released), test("recorded", recorded)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual([
      'holders › released: passed',
      'holders › recorded: passed',
    ]);
  });

  it('answer a spawned instance with a native replacement, and fail the test when one panics', async () => {
    const source = testModule(`
fn describe(n: Int) -> String: "number"

ista async fn describes() -> String:
  describe(42)

ista async fn native():
  const mockDescribe = mock(describe, toString)
  assertEq(await (spawn describes()).result(), Ok("42"))

ista async fn breaking():
  const mockDescribe = mock(describe, fn(n: Int) -> String: panic("the replacement broke"))
  _ = await (spawn describes()).result()

@Suite{"replacements"}
fn suite() -> Array<Test>: [test("native", native), test("breaking", breaking)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual([
      'replacements › native: passed',
      'replacements › breaking: failed: the replacement broke',
    ]);
  });

  it('drop an answer whose caller let go of its future, so a receive losing a select takes nothing', async () => {
    const source = testModule(`
extern sendable struct Queue<T: Sendable>
extern fn queueOf(name: String) -> Queue<Int>

# The program's own read of a queue, its seam a test mocks.
ista async fn receive<T: Sendable>(self: Queue<T>) -> T: panic("reached the host")

ista async fn pollsThenWaits() -> Int:
  const polled: Int = select:
    case queueOf("q").receive() as n:
      n
    else:
      0
  polled + await queueOf("q").receive()

ista async fn posted():
  const fake = FakeQueue<Queue<Int>, Int>{make: handle}
  const mockQueueOf = mock(queueOf, fake.open)
  const mockReceive = mock(receive, fake.receive)
  const started = spawn pollsThenWaits()
  await started.idle()
  fake.post("q", 5)
  assertEq(await started.result(), Ok(5))

@Suite{"withdrawn"}
fn suite() -> Array<Test>: [test("posted after a lost select", posted)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual([
      'withdrawn › posted after a lost select: passed',
    ]);
  });

  it('of a failed test reach no later test, each running in a world of its own', async () => {
    const source = testModule(`
fn greet() -> String: "hello"

ista async fn failsMocked() -> Unit:
  const mockGreet = mock(greet, fn(): "mocked")
  panic("failed")

ista async fn unmocked():
  assertEq(greet(), "hello")

@Suite{"isolated"}
fn isolated() -> Array<Test>: [test("fails", failsMocked), test("next", unmocked)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual([
      'isolated › fails: failed: failed',
      'isolated › next: passed',
    ]);
  });

  it('replace a function or extern with defaults after its prologue computes omitted arguments, without corrupting replacement parameters', async () => {
    const mocked = (types: string, replacement: string) =>
      testModule(`
fn foo(a: Int, b: String = "hello") -> Int: a
${replacement}

ista async fn checkDefaultsMock():
  const registration = mock${types}(foo, rep)
  assertEq(foo(10), 1000)

@Suite{"defaults mock"}
fn suite() -> Array<Test>: [test("defaults", checkDefaultsMock)]
`);
    // Named at a type leaving `b` out, the replacement would get an argument it doesn't take.
    await expect(
      reportsOf(mocked('<(Int,), Int>', 'fn rep(a: Int, c: Int = 100) -> Int: a * c')),
    ).rejects.toThrow(`error ${checkerDiagnostics.mockLeavesDefaults.code}`);
    const whole = mocked('', 'fn rep(a: Int, b: String) -> Int: a * 100');
    expect(outcomesOf(await reportsOf(whole))).toEqual(['defaults mock › defaults: passed']);
  });

  it('leave no target frame in the trace when a call leaving defaults out hands over to a mock', async () => {
    const source = testModule(`
fn target(a: Int = 1) -> String: String(a)

ista async fn handedOverTrace():
  const mockTarget = mock(target, fn(a: Int) -> String: Error{message: "m", code: String(a)}.trace)
  assert("target" not in target(1))
  assert("target" not in target())

@Suite{"default traces"}
fn suite() -> Array<Test>: [test("handed over", handedOverTrace)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual(['default traces › handed over: passed']);
  });

  it('name an extern with defaults once in a trace when called with a default left out', async () => {
    const source = testModule(`
extern fn hostDefault(a: Int = 1) -> Int

ista async fn unmockedExternWithDefault():
  _ = hostDefault()

@Suite{"extern default trace"}
fn suite() -> Array<Test>: [test("unmocked extern", unmockedExternWithDefault)]
`);
    const [report] = await reportsOf(source);
    const panicTrace = report?.outcome.kind === 'failed' ? report.outcome.trace : '';
    expect(panicTrace.split('\n').filter((line) => line.includes('hostDefault'))).toHaveLength(1);
  });

  it('records calls to a mocked dispose of a shared struct without leaving a dangling handle across a commit (§16, §18)', async () => {
    const source = testModule(`
shared struct Lease:
  id: Int

fn dispose(self: Lease): ()

ista async fn mockedDispose():
  const m = mock(dispose, fn(self: Lease): ())
  const l = new Lease{id: 1}
  drop l
  await time.delay(1s)
  assertEq(m.calls().length(), 1)

@Suite{"mock dispose"}
fn suite() -> Array<Test>: [test("mocked dispose", mockedDispose)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual(['mock dispose › mocked dispose: passed']);
  });

  it('of a dispose recording the disposed value never dispose it again as they are released, read back from a snapshot too (§16, §18)', async () => {
    const source = testModule(`
shared struct Lease:
  id: Int
  disposals: Shared<Int>

fn dispose(self: Lease):
  self->disposals->value += 1

ista async fn recorded() -> Int:
  const real = new Shared{value: 0}
  let mocked = 0
  {
    const m = mock(dispose, fn(self: Lease): {
      mocked += 1
    })
    const l = new Lease{id: 1, disposals: real}
    drop l
    await time.delay(1s)
    assertEq([mocked, m.calls().length()], [1, 1])
  }
  real->value

ista async fn once():
  assertEq(await recorded(), 0)

ista async fn onceReadBack():
  assertEq(await (testing.spawnCrashingEveryAwait(recorded)).result(), Ok(0))

@Suite{"mock dispose"}
fn suite() -> Array<Test>: [test("once", once), test("once read back", onceReadBack)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual([
      'mock dispose › once: passed',
      'mock dispose › once read back: passed',
    ]);
  });

  it('of a dispose recording a value it disposed leave what that value held to its other holders, read back from a snapshot (§14, §16)', async () => {
    const source = testModule(`
shared struct Inner:
  id: Int
  log: Shared<Array<String>>

fn dispose(self: Inner):
  self->log->value.push("inner disposed")

shared struct Outer:
  inner: Inner

fn dispose(self: Outer): ()

ista async fn held() -> Array<String>:
  const log = new Shared<Array<String>>{value: []}
  const m = mock(dispose, fn(self: Outer): ())
  const inner = new Inner{id: 1, log}
  const outer = new Outer{inner}
  drop outer
  await time.delay(1ms)
  drop inner
  log->value.push("inner dropped")
  # m lets go at the end, where its disposal runs, so the result holds a clone of the log.
  clone(log->value)

ista async fn readBack():
  assertEq(await testing.spawnCrashingEveryAwait(held).result(), Ok(["inner disposed", "inner dropped"]))

@Suite{"mock dispose"}
fn suite() -> Array<Test>: [test("read back", readBack)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual(['mock dispose › read back: passed']);
  });
  it('hand their replacement a `mut` parameter living in a cell as its value, not the cell (§7.3, §18)', async () => {
    const source = testModule(`
fn kept(mut xs: Array<Int>) -> Int: { xs.push(0); xs.length() - 1 }

fn mocked():
  const counted = mock(kept, fn(xs): xs.length() * 10)
  assertEq(kept([1, 2]), 20)
  assertEq(counted.calls(), [([1, 2],)])

@Suite{"mut target"}
fn suite() -> Array<Test>: [test("mocked", mocked)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual(['mut target › mocked: passed']);
  });
});
