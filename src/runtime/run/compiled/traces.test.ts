/**
 * A panic's trace after a wait (§12): the frames since its call resumed, then each call awaiting the
 * one before, each where it waits, alike when every await crashes the segment and it runs again from
 * its snapshot; a call nothing awaits ends the trace at its own frame. A resolver dropped unresolved
 * panics where it was let go, which names who dropped it (§16).
 */

import { describe, expect, it } from 'vitest';
import { runtimeImport } from '../../../../test/main-runs.test-kit.ts';
import { compiledEncoded } from '../../../compiler/compile.test-kit.ts';
import { lines } from '../../../compiler/parser/parse.test-kit.ts';
import type { EncodedDefinition } from '../../../definition/definition.ts';
import type { InstanceState } from '../../instance-state.ts';
import { startToEnd, testRuntime } from '../../runtime.test-kit.ts';

/** Instance "i" running `root`, which awaits `caller`, which awaits `before`, which panics after its commit. */
const awaitedChain = running(
  'ista async fn before() -> Int:',
  '  await runtime.commit()',
  '  failure()',
  'ista async fn caller() -> Int: await before()',
  'ista async fn root() -> Int: await caller()',
);

/** Instance "i" running `root`, which selects on `caller`'s future, which awaits `before`, which panics after a commit. */
const selectedChain = running(
  'ista async fn before() -> Int:',
  '  await runtime.commit()',
  '  failure()',
  'ista async fn caller() -> Int: await before()',
  'ista async fn root() -> Int:',
  '  await select:',
  '    case caller() as got: got',
);

/** Instance "i" running `root`, which starts `before`, awaited by nothing, then commits. */
const startedAlone = running(
  'ista async fn before() -> Int:',
  '  await runtime.commit()',
  '  failure()',
  'ista async fn root() -> Int:',
  '  const started = before()',
  '  await runtime.commit()',
  '  await runtime.commit()',
  '  1',
);

/** Instance "i" running `root`, which awaits an awaitable whose `onAwait` drops its resolver. */
const droppingResolver = running(
  'struct Forgets { type Mode = Ista }',
  'ista fn onAwait(self: Forgets, done: Resolver<Int, Ista>): ()',
  'ista async fn root() -> Int: await Forgets',
);

/** Instance "i" running `root`, which recurses past the host's stack, building an array at each call. */
const nestingTooDeep = running(
  'ista fn nest(depth: Int) -> Int: [depth].length() + nest(depth + 1)',
  'ista async fn root() -> Int: nest(0)',
);

/** A live `main` awaiting `before`, which panics once it resumes after awaiting `leaf`. */
const liveChain = compiledEncoded(
  lines(
    'live fn failure() -> Int: panic("deep")',
    'live async fn leaf() -> Int: 1',
    'live async fn before() -> Int:',
    '  _ = await leaf()',
    '  failure()',
    'live async fn main() -> Int: await before()',
  ),
);

/** The program running `root` in instance "i", `declarations` after `failure`, on line 2. */
function running(...declarations: string[]): EncodedDefinition {
  return compiledEncoded(
    lines(
      runtimeImport,
      'ista fn failure() -> Int: panic("deep")',
      ...declarations,
      'live async fn main() -> Int: await runtime.run("i") root()',
    ),
  );
}

/** How instance "i" ended, started from `encoded` as `start` says. */
async function endOf(
  encoded: EncodedDefinition,
  start: { readonly crashEveryAwait?: boolean } = {},
): Promise<InstanceState> {
  const test = testRuntime();
  await startToEnd(test, encoded, start);
  return test.runtime.inspect('i').state;
}

/** The recursion panic (§14). */
const recursionPanic = 'A call nests deeper than the runtime allows.';

/** The line of a trace standing in the prelude's `dispose`. */
const preludeDispose = /^at \/std\/prelude\.dispose\b/u;

/** A trace's line: the function it names in `/pkg/main`, and its line there. */
const frameLine = /^at \/pkg\/main\.(?<name>\S+) \(\/pkg\/main:(?<line>\d+):/u;

/** A panic `deep` as `framesOf` reads its trace; any other ending as it is. */
function panicFrames(state: InstanceState): unknown {
  return state.kind === 'panicked' && state.message === 'deep' ? framesOf(state.trace) : state;
}

/** Each line of `trace` as the function it names and its line in `/pkg/main`. */
function framesOf(trace: string): readonly string[] {
  return trace
    .split('\n')
    .map((frame) => frameLine.exec(frame))
    .map((found) => `${found?.groups?.name ?? '?'}:${found?.groups?.line ?? '?'}`);
}

describe('a dropped resolver', () => {
  it('panics with a trace standing where it was let go: its `dispose`, at the await', async () => {
    const state = await endOf(droppingResolver);
    const [disposing, ...rest] = state.kind === 'panicked' ? state.trace.split('\n') : [];
    expect(disposing).toMatch(preludeDispose);
    expect(framesOf(rest.join('\n'))[0]).toBe('root:5');
  });
});

describe('a recursion past the host stack', () => {
  // The stack may run out in the array's builder before the call: the panic stands at the call all
  // the same, and a termination unwinding it ends the instance with it (§14).
  it('panics at the innermost call, which a termination keeps', async () => {
    const test = testRuntime();
    await startToEnd(test, nestingTooDeep, {});
    const panicked = test.runtime.inspect('i').state;
    expect(panicked).toMatchObject({ kind: 'panicked', message: recursionPanic });
    const trace = panicked.kind === 'panicked' ? panicked.trace : '';
    expect(new Set(framesOf(trace).slice(0, 100))).toEqual(new Set(['nest:3']));
    const { state } = await test.runtime.terminate('i');
    expect(state).toEqual({ kind: 'terminated', message: recursionPanic, trace });
  });
});

describe('a trace after a wait', () => {
  it.each([false, true])(
    'lists each call awaiting the one that panicked (crashing at every await: %s)',
    async (crashEveryAwait) => {
      expect(panicFrames(await endOf(awaitedChain, { crashEveryAwait }))).toEqual([
        'failure:2',
        'before:5',
        'caller:6',
        'root:7',
      ]);
    },
  );

  it('lists them where the panic ends a live run, past every call', async () => {
    const ended = await startToEnd(testRuntime(), liveChain, {});
    expect(ended.kind === 'panicked' ? framesOf(ended.trace) : ended).toEqual([
      'failure:1',
      'before:5',
      'main:6',
    ]);
  });

  it("continues through a `select` waiting on a case's future as through an `await`", async () => {
    expect(panicFrames(await endOf(selectedChain))).toEqual([
      'failure:2',
      'before:5',
      'caller:6',
      'root:8',
    ]);
  });

  it('ends at the frame of a call nothing awaits', async () => {
    expect(panicFrames(await endOf(startedAlone))).toEqual(['failure:2', 'before:5']);
  });
});
