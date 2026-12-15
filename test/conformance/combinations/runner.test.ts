/**
 * The combination runner names what fails (docs/work/language-coverage/plan.md § P2): a broken
 * expectation of each generator fails the one run or check it belongs to, by a name that rebuilds
 * it, whatever shares its combined module; a known bug passes until it is fixed; a dense program's
 * failing draw is reported with its seed.
 */

import { isDeepStrictEqual } from 'node:util';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { densePrograms } from './dense.ts';
import { checkedSets, runSets } from './equivalences/forms.ts';
import { equivalenceChecks, equivalenceRuns } from './equivalences.ts';
import type { GeneratedRun } from './generated.ts';
import { generationsAt } from './generators.ts';
import { grid } from './grids/holders.ts';
import { gridRuns } from './grids.ts';
import { type Result, resultsOf } from './runner.ts';
import { contexts } from './templates/holders.ts';
import { cases } from './templates/values.ts';
import { contextRuns } from './templates.ts';

/** A grid cell's name: its grid's, then each dimension's value. */
const rowName = /^holders · \w+ · \w+ · \w+ · \w+$/u;

/** The names of `results` whose run or check showed otherwise than it states. */
const failing = (results: readonly Result[]) =>
  results.filter(({ shown, stated }) => !isDeepStrictEqual(shown, stated)).map(({ name }) => name);

/** `runs` with the one at `at` expecting another outcome. */
const brokenAt = (runs: readonly GeneratedRun[], at: number, outcome = '"broken"') =>
  runs.map((run, index): GeneratedRun => (index === at ? { ...run, expected: { outcome } } : run));

describe('the combination runner', () => {
  it('fails a context run whose expectation is broken by its name, the rest of its module holding', async () => {
    const runs = contextRuns(cases.slice(0, 4), contexts.slice(0, 3));
    const results = await resultsOf({ name: 'contexts', runs: brokenAt(runs, 5), checks: [] });
    expect(failing(results)).toEqual([runs[5]?.name]);
  });

  it("runs alone a run its combined module can't hold, so its failure names it", async () => {
    const runs = contextRuns(cases.slice(0, 2), contexts.slice(0, 1));
    const unbuilt: GeneratedRun = {
      ...(runs[0] as GeneratedRun),
      name: 'unbuilt',
      body: ['"text"'],
    };
    const results = await resultsOf({ name: 'contexts', runs: [...runs, unbuilt], checks: [] });
    expect(failing(results)).toEqual(['unbuilt']);
    expect(String(results.at(-1)?.shown)).toContain("can't be built");
  });

  it('fails the member of an equivalence set showing otherwise, run or checked', async () => {
    const runs = equivalenceRuns(runSets.slice(0, 1));
    const [check, ...others] = equivalenceChecks(checkedSets.slice(0, 1));
    const broken = { ...(check as (typeof others)[number]), codes: [1] };
    const results = await resultsOf({
      name: 'equivalences',
      runs: brokenAt(runs, 1),
      checks: [broken, ...others],
    });
    expect(failing(results)).toEqual([runs[1]?.name, broken.name]);
  });

  it('fails the grid cell showing otherwise, by the values of its row', async () => {
    const runs = gridRuns(grid, 2).slice(0, 6);
    const results = await resultsOf({ name: 'grid', runs: brokenAt(runs, 2), checks: [] });
    expect(failing(results)).toEqual([runs[2]?.name]);
    expect(runs[2]?.name).toMatch(rowName);
  });

  it('holds a known bug while its run shows otherwise than the spec, which its fix ends', async () => {
    const [run] = contextRuns(cases.slice(0, 1), contexts.slice(0, 1));
    const known = { ...(run as GeneratedRun), knownBug: 'B400', expected: { outcome: '0' } };
    const [result] = await resultsOf({ name: 'contexts', runs: [known], checks: [] });
    expect(result).toMatchObject({
      knownBug: 'B400',
      stated: { outcome: 0 },
      shown: { outcome: 34 },
    });
  });

  it("names quick's sample by its seed", async () => {
    const names = (await generationsAt('quick')).map(({ name }) => name);
    expect(names).toContain('contexts (seed 1)');
  });

  it('reports a dense program failing with the seed and the program that failed', () => {
    const details = fc.check(
      fc.property(densePrograms(), ({ outcome }) => outcome === '"broken"'),
      { seed: 1, numRuns: 5 },
    );
    expect(details).toMatchObject({ failed: true, seed: 1 });
    expect(details.counterexample?.[0]?.text).toContain('ista async fn _main() -> String:');
  });
});
