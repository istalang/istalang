/**
 * The std's string code (strings.ista, the prelude's `join`, decimal.ista's text) takes time linear
 * in the text: each runs over n and over 10n items, and the larger may take at most 30 times as
 * long, where quadratic code would take 100. Linear code measures up to about 12 here (decimal's
 * BigInt digits grow it a little faster), so 30 leaves room both ways.
 *
 * Each program is deployed once, outside the timing, and started as a host starts it. A start is
 * timed in the process's CPU time, which another process's load doesn't add to as it does to wall
 * time, and the fastest of several starts counts, since a stall only ever adds; the two sizes take
 * turns, so a burst of load hits both alike.
 */

import process from 'node:process';
import { describe, expect, it } from 'vitest';
import { liveMain } from '../../../test/main-runs.test-kit.ts';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import type { EncodedDefinition } from '../../definition/definition.ts';
import { testRuntime } from '../../runtime/runtime.test-kit.ts';

/** Each operation, as the expression giving an Int that runs it over `n` items. */
const operations: Readonly<Record<string, (n: number) => string>> = {
  split: (n) => `strings.split(strings.repeat("ab,", ${n}), ",").length()`,
  replaceAll: (n) => `strings.replaceAll(strings.repeat("ab,", ${n}), ",", ";").length()`,
  lastIndexOf: (n) => `strings.lastIndexOf(strings.repeat("ab", ${n}), "b")`,
  padStart: (n) => `strings.padStart("x", ${n}, "ab").length()`,
  format: (n) =>
    `strings.format(strings.repeat("{}", ${n}), ...strings.split(strings.repeat("a", ${n}), "")).length()`,
  join: (n) => `strings.split(strings.repeat("a", ${n}), "").join(",").length()`,
  decimal: (n) =>
    `decimalText(strings.repeat("1", ${n}) + "." + strings.repeat("2", ${n})).length()`,
};

const samples = 5;

/** The program whose `main` gives what `expression` does. */
function program(expression: string): EncodedDefinition {
  return compiledEncoded(`import * as runtime from '/std/runtime'
import * as strings from '/std/strings'
import Decimal from '/std/decimal'

fn decimalText(text: String) -> String:
  match Decimal.parse(text):
    case Ok(value): String(value)
    case Err(error): panic(error.message)

${liveMain('Int')}
ista async fn _main() -> Int: ${expression}
`);
}

/** The CPU time this process has spent, in milliseconds. */
function cpuTime(): number {
  const { user, system } = process.cpuUsage();
  return (user + system) / 1000;
}

interface Run {
  readonly time: number;
  readonly ended: string;
}

/** `expression`'s program, deployed: each call starts it once more, and gives its CPU time. */
function deployedRun(expression: string): () => Promise<Run> {
  const deployed = testRuntime().runtime.deploy(program(expression));
  let started = 0;
  return async () => {
    started += 1;
    const before = cpuTime();
    const { state } = await deployed.start(`sample ${started}`);
    return { time: cpuTime() - before, ended: state.kind };
  };
}

const fastest = (runs: readonly Run[]): number => Math.min(...runs.map(({ time }) => time));

describe('string code', () => {
  it.each(Object.entries(operations))(
    '%s takes time linear in its text',
    { timeout: longTestTimeout },
    async (_, operation) => {
      const runSmall = deployedRun(operation(4000));
      const runLarge = deployedRun(operation(40_000));
      const small: Run[] = [];
      const large: Run[] = [];
      for (let sample = 0; sample < samples; sample += 1) {
        // biome-ignore lint/performance/noAwaitInLoops: starts running side by side would time each other.
        small.push(await runSmall());
        large.push(await runLarge());
      }
      const endings = new Set([...small, ...large].map(({ ended }) => ended));
      expect([...endings]).toEqual(['finished']);
      expect(fastest(large) / fastest(small)).toBeLessThan(30);
    },
  );
});
