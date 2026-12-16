/**
 * What the runner reports of a test whose mocks fail it (§18): a replacement panicking in the
 * instance holding it, a failed test's mocks reaching no later test, and an unmocked extern's
 * frame in a failed test's trace. Mocks a passing test can state are conformance suites
 * (test/conformance/18-testing/00-testing/mocks.test.ista).
 */

import { describe, expect, it } from 'vitest';
import { reportsOf } from '../../../test/main-runs.test-kit.ts';
import { outcomesOf, testModule } from './testing.test-kit.ts';

describe('mocks', () => {
  it('fail the test when a replacement answering a spawned instance panics', async () => {
    const source = testModule(`
fn describe(n: Int) -> String: "number"

ista async fn describes() -> String:
  describe(42)

ista async fn breaking():
  const mockDescribe = mock(describe, fn(n: Int) -> String: panic("the replacement broke"))
  _ = await (spawn describes()).result()

@Suite{"replacements"}
fn suite() -> Array<Test>: [test("breaking", breaking)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual([
      'replacements › breaking: failed: the replacement broke',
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
});
