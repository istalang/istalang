/**
 * A mock's replacement may write a handle the test module declares (§18), where a project ids its
 * test module without the `.test.ista` ending (B804): the checker tells a test module by what the
 * program loaded it as, not by its id.
 */

import { describe, expect, it } from 'vitest';
import { reportedIn } from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';

const replacement = `
import mock, Suite, test, Test from '/std/testing'

shared struct Box:
  v: Int

fn read(b: Box) -> Int: b->v

@Suite{"s"}
fn suite() -> Array<Test>: [
  test("writes a box the test module declares", async fn(): { const m = mock(read, fn(b: Box): { b->v += 1; 0 }); drop m })
]
`;

function reportedFor(key: string) {
  const { source, diagnostics } = diagnosedAt(stdProgramOf({ [key]: replacement }), key);
  return reportedIn(source, diagnostics).codes;
}

describe('a mock writing a handle its test module declares', () => {
  it('is accepted in a test module a project ids without its extension', () => {
    expect(reportedFor('a.test.ista')).toEqual([]);
  });
});
