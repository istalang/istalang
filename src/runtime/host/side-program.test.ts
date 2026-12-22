/**
 * How a start ends (definition/runs/live-ends.ts), as the side programs' runner gives it
 * (host/side-program.ts): its value, or its failure typed, each start ending on its own.
 */

import { describe, expect, it } from 'vitest';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import { lines } from '../../compiler/parser/parse.test-kit.ts';
import { keyedTablesOf } from '../../definition/run/program-identity.ts';
import type { LiveEnd } from '../../definition/runs/live-ends.ts';
import { stdNatives } from '../../stdlib/natives.ts';
import { ManualClock } from '../clock.ts';
import { startLive } from '../program.ts';
import { compiledInProcess } from '../run/compiled/in-process.ts';
import { testSeed } from '../runtime.test-kit.ts';
import { sideProgramRunner } from './side-program.ts';

/** How `main` of the program `body` makes ends, each step given `fuel` when given. */
async function mainEnded(body: readonly string[], fuel?: number): Promise<LiveEnd> {
  const program = compiledEncoded(lines(...body));
  const { end } = await startLive(
    keyedTablesOf(program),
    { natives: stdNatives, clock: new ManualClock(), seed: testSeed },
    fuel === undefined ? {} : { budget: { fuel } },
    { code: compiledInProcess(program.definition) },
  );
  return end;
}

describe('a start ends', () => {
  it('finished, with the value its function returned beside its JSON', async () => {
    const end = await mainEnded(['live async fn main() -> Int: 6 * 7']);
    expect(end).toMatchObject({ kind: 'finished', value: 42n, encoded: { text: '42' } });
  });

  it('failed by a panic, with its message', async () => {
    const end = await mainEnded(['live async fn main() -> Int: panic("no")']);
    expect(end).toMatchObject({ kind: 'failed', failure: { kind: 'panicked', message: 'no' } });
  });

  it('failed out of fuel, told apart from a panic by its kind, not its message', async () => {
    const end = await mainEnded(
      ['fn spun(n: Int) -> Int: spun(n + 1)', 'live async fn main() -> Int: spun(0)'],
      1000,
    );
    expect(end).toMatchObject({ kind: 'failed', failure: { kind: 'outOfFuel' } });
  });
});

describe("the side programs' runner", () => {
  it('ends each start on its own, in the order of its keys', () => {
    const program = compiledEncoded(
      lines(
        'fn answer() -> Int: 6 * 7',
        'fn refused() -> Int: panic("no")',
        'live async fn main(): ()',
      ),
    );
    const keyOf = (name: string) =>
      keyedTablesOf(program).tables.starts.find(({ key }) => key.endsWith(`.${name}()`))?.key ?? '';
    const ends = sideProgramRunner(stdNatives).run({
      definition: program.definition,
      keys: [keyOf('answer'), keyOf('refused'), keyOf('answer')],
    });
    expect(ends).toMatchObject([
      { kind: 'finished', value: 42n },
      { kind: 'failed', failure: { kind: 'panicked', message: 'no' } },
      { kind: 'finished', value: 42n },
    ]);
  });
});

describe('a side run refuses', () => {
  /** How the side start of `name` in the program `body` ends. */
  const sideEnded = (body: readonly string[], name: string, fuel?: number): LiveEnd => {
    const program = compiledEncoded(lines(...body, 'live async fn main(): ()'));
    const key =
      keyedTablesOf(program).tables.starts.find((each) => each.key.endsWith(`.${name}()`))?.key ??
      '';
    const runner = sideProgramRunner(stdNatives, fuel === undefined ? {} : { fuel });
    const [end] = runner.run({ definition: program.definition, keys: [key] });
    return end ?? { kind: 'unsettled' };
  };

  it.each([
    ['clock', ["from '/std/time' import * as time", 'fn read() -> Int: time.now().value']],
    [
      'random',
      ["from '/std/random' import * as random", 'fn read() -> Int: random.integer(0..10)'],
    ],
    ['log', ["from '/std/log' import * as log", 'fn read() -> Int:', '  log.info("hi")', '  1']],
    ['host', ['extern fn ask() -> Int', 'fn read() -> Int: ask()']],
  ])('%s, as its own failure where reached', (capability, body) => {
    expect(sideEnded(body, 'read')).toMatchObject({
      kind: 'failed',
      failure: { kind: 'refused', capability },
    });
  });

  it('nothing else: zone data reads', () => {
    const body = [
      "from '/std/time' import Zone",
      'fn read() -> String: String(Zone.parse("Europe/Berlin")!)',
    ];
    expect(sideEnded(body, 'read')).toMatchObject({
      kind: 'finished',
    });
  });

  it('a call that never ends, out of fuel', () => {
    const body = ['fn spun(n: Int) -> Int: spun(n + 1)', 'fn read() -> Int: spun(0)'];
    expect(sideEnded(body, 'read', 1000)).toMatchObject({
      kind: 'failed',
      failure: { kind: 'outOfFuel' },
    });
  });
});
