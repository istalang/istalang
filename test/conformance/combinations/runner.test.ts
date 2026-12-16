/**
 * The combination runner names what fails (docs/work/language-coverage/plan.md § P2): a broken
 * expectation of each generator fails the one run or check it belongs to, by a name that rebuilds
 * it, whatever shares its combined module, and runs meeting badly fail as their meeting; a known
 * bug is marked with what it shows today.
 */

import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { checkedSets, runSets } from './equivalences/calls.ts';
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

  it('marks a known bug with what its run shows today, exactly', async () => {
    const [run] = contextRuns(cases.slice(0, 1), contexts.slice(0, 1));
    const known: GeneratedRun = {
      ...(run as GeneratedRun),
      expected: { outcome: '0' },
      knownBug: { bug: 'B400', observed: { outcome: '34' } },
    };
    const [result] = await resultsOf({ name: 'contexts', runs: [known], checks: [] });
    expect(result).toMatchObject({ stated: { outcome: 0 }, shown: { outcome: 34 } });
    expect(result?.knownBug).toEqual({ bug: 'B400', observed: { outcome: 34 } });
  });

  it('fails runs meeting badly in one module, each holding alone, as their meeting', async () => {
    const [first, second] = contextRuns(cases.slice(0, 2), contexts.slice(0, 1)) as GeneratedRun[];
    const clashing = (run: GeneratedRun | undefined, value: string): GeneratedRun => ({
      ...(run as GeneratedRun),
      declarations: [`fn clash() -> Int: ${value}`],
    });
    const runs = [clashing(first, '1'), clashing(second, '2')];
    const results = await resultsOf({ name: 'contexts', runs, checks: [] });
    expect(failing(results)).toEqual([`combined module #1, of 2 runs from ${first?.name}`]);
  });

  it('runs a run with modules beside its own, and a persisted one', async () => {
    const runs = contextRuns(
      cases.slice(0, 3),
      contexts.filter(({ name }) => name === 'otherModule' || name === 'persisted'),
    );
    const results = await resultsOf({ name: 'contexts', runs, checks: [] });
    expect(runs.some(({ persisted }) => persisted === true)).toBe(true);
    expect(failing(results)).toEqual([]);
  });

  it("names quick's samples by their share", async () => {
    const names = (await generationsAt('quick')).map(({ name }) => name);
    expect(names).toEqual(
      expect.arrayContaining(['contexts (one in 11)', 'equivalences (one in 4)']),
    );
  });
});
