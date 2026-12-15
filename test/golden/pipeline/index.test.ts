/**
 * The pipeline's host modules: each run's an instance of its own, so what one run's host keeps
 * never shows in another's, even with the runs overlapping (a run a timed-out test left going,
 * beside the next test's).
 */

import { expect, it } from 'vitest';
import { tempProject } from '../../../src/project/project.test-kit.ts';
import { hostOf } from './index.ts';

/** A host module keeping what it served: a count of its calls. */
const countingHost = `
let served = 0;
export default { next: () => { served += 1; return served; } };
`;

it('loads a host module afresh for each run, however the loads overlap', async () => {
  const directory = `${tempProject({ 'host.mjs': countingHost })}/`;
  const run = { directory, path: 'main.ista', text: '', host: 'host.mjs' };
  const hosts = await Promise.all([hostOf(run), hostOf(run)]);
  const firstCalls = hosts.map((externs) => (externs.next as () => number)());
  expect(firstCalls).toEqual([1, 1]);
});
