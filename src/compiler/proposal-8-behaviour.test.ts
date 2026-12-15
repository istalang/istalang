/**
 * Proposal 8's behaviour table, the rows its kinds decide that a run shows beyond its value: the
 * entries a function generic over its kind compiles to, what a store sees committed, and the host's
 * calls of a delegated extern. The rows the checker decides are the conformance tree's
 * (test/conformance/09-marks/); those on trailing lambdas are proposal 20's
 * (proposal-20-behaviour.test.ts), and those on contexts CX's (runtime/host/contexts.test.ts).
 */

import { describe, expect, it } from 'vitest';
import type { KeyedDefinition } from '../definition/definition.ts';
import { startToEnd, testRuntime } from '../runtime/runtime.test-kit.ts';
import { compiledEncoded } from './compile.test-kit.ts';
import { lines } from './parser/parse.test-kit.ts';

/** What an entry's name writes after its function's: an instance's type arguments. */
const typeArguments = /<.*$/u;

/** The modes of the code entries named `name`, each once, any instance of it, in `keyed`'s Definition. */
function modesOf({ definition }: KeyedDefinition, name: string): readonly string[] {
  return definition.functions
    .flatMap((entry) =>
      entry.kind === 'code' && entry.name?.replace(typeArguments, '') === name ? [entry.mode] : [],
    )
    .filter((mode, index, all) => all.indexOf(mode) === index)
    .toSorted();
}

const timeImport = "import * as time from '/std/time'";

/** `K async fn twice`, generic over its kind, waiting once. */
const twice = lines(
  timeImport,
  'K async fn twice<K in Persistence>(x: Int) -> Int:',
  '  await time.delay(1ms)',
  '  x * 2',
);

const retry =
  'K async fn retry<K in Persistence, T>(f: Fn<(), Future<T, K>, K>, times: Int) -> T: await f()';

describe('proposal 8 behaviour table: kinds', () => {
  it('a function generic over its kind has an entry per kind it is used at', () => {
    const text = compiledEncoded(
      lines(
        twice,
        'live async fn fromLive() -> Int: await twice(1)',
        "import * as runtime from '/std/runtime'\nlive async fn main() -> Int: await runtime.run(runtime.id()) _main()\nista async fn _main() -> Int: await twice(2)",
      ),
    );
    expect(modesOf(text, '/pkg/main.twice')).toEqual(['ista', 'live']);
  });
  it('each entry of a function generic over its kind runs as its kind', async () => {
    const live = testRuntime();
    const fromLive = compiledEncoded(lines(twice, 'live async fn main() -> Int: await twice(1)'));
    expect(await startToEnd(live, fromLive)).toEqual({ kind: 'finished', outcome: '2' });
    expect(live.store.commits).toEqual([]);
    const ista = testRuntime();
    const fromIsta = compiledEncoded(
      lines(
        twice,
        "import * as runtime from '/std/runtime'\nlive async fn main() -> Int: await runtime.run(runtime.id()) _main()\nista async fn _main() -> Int: await twice(2)",
      ),
    );
    expect(await startToEnd(ista, fromIsta)).toEqual({ kind: 'finished', outcome: '4' });
    expect(ista.store.commits.length).toBeGreaterThan(0);
  });
  it('a `live async fn` waits in memory and writes nothing to the store across its wait', async () => {
    const test = testRuntime();
    const text = compiledEncoded(
      lines(timeImport, 'live async fn main() -> Int:', '  await time.delay(5ms)', '  7'),
    );
    expect(await startToEnd(test, text)).toEqual({ kind: 'finished', outcome: '7' });
    expect(test.store.commits).toEqual([]);
  });
  it('an ista main commits at its wait, as every main did', async () => {
    const test = testRuntime();
    const text = compiledEncoded(
      lines(
        timeImport,
        "import * as runtime from '/std/runtime'\nlive async fn main() -> Int: await runtime.run(runtime.id()) _main()\nista async fn _main() -> Int:",
        '  await time.delay(5ms)',
        '  7',
      ),
    );
    expect(await startToEnd(test, text)).toEqual({ kind: 'finished', outcome: '7' });
    expect(test.store.commits.length).toBeGreaterThan(0);
  });
  it('ista code delegates a live call instead of making it', async () => {
    const delegated = compiledEncoded(
      lines(
        "import * as runtime from '/std/runtime'",
        'extern live async fn get(u: String) -> String',
        'extern live fn charge(id: String) -> Int',
        'ista async fn f() -> String:',
        '  const page = await runtime.delegate get("u")',
        '  `${page} ${await runtime.delegate charge("o/1")}`',
        'live async fn main() -> String: await runtime.run("o1") f()',
      ),
    );
    const host = {
      '/pkg/main.get(String)': (u: string) => Promise.resolve(`page ${u}`),
      '/pkg/main.charge(String)': () => 7n,
    };
    expect(await startToEnd(testRuntime({ externs: host }), delegated)).toEqual({
      kind: 'finished',
      outcome: '"page u 7"',
    });
  });
  it('`time.delay` in live code is a live timer', async () => {
    const test = testRuntime();
    const text = compiledEncoded(
      lines(
        timeImport,
        'live async fn wait() -> Int:',
        '  await time.delay(5s)',
        '  1',
        'live async fn main() -> Int: await wait()',
      ),
    );
    expect(await startToEnd(test, text)).toEqual({ kind: 'finished', outcome: '1' });
    expect(test.store.commits).toEqual([]);
  });
  it('`retry` given a live function runs live, and given an ista one runs ista', () => {
    const text = compiledEncoded(
      lines(
        retry,
        'live async fn fetchLive() -> Int: 1',
        'ista async fn fetchIsta() -> Int: 2',
        'live async fn inLive() -> Int: await retry(fetchLive, 3)',
        "import * as runtime from '/std/runtime'\nlive async fn main() -> Int: await runtime.run(runtime.id()) _main()\nista async fn _main() -> Int: await retry(fetchIsta, 3)",
      ),
    );
    expect(modesOf(text, '/pkg/main.retry')).toEqual(['ista', 'live']);
  });
});
