/**
 * A task asking for tests is passed by a suite that passes the right module and fails each broken one. A
 * grading that counted every mutant as caught would pass any suite, which `verify` on the reference solutions,
 * passing either way, can't show.
 */

import { afterAll, expect, it } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { taskNamed } from '../tasks.ts';
import { graderOf } from './grader.ts';
import { judged } from './grading.ts';

const grader = graderOf('plain');
afterAll(() => grader.close());

const joinsOnly = `from '/pkg/waitlist' import join, Waitlist
from '/std/testing' import assertEq, Suite, Test, test

@Suite{"joining"}
fn joinSuite() -> Array<Test>: [test("gives the place", joins)]

fn joins():
  let list = Waitlist{}
  assertEq(join(&list, "ada"), Ok(1))
`;

it('fails a suite naming each broken module it lets through', {
  timeout: longTestTimeout,
}, async () => {
  const answer = new Map([['waitlist.test.ista', joinsOnly]]);
  const judgement = await judged(taskNamed('write-the-tests'), answer, 'weak-suite', grader);
  const reasons = judgement.kind === 'failed' ? judgement.reasons : [];
  expect(reasons).toContain("its tests pass on the broken module 'waits-one-hour'");
  expect(reasons).not.toContain("its tests pass on the broken module 'counts-from-zero'");
});
