/**
 * The desugaring table's contract (index.ts), whatever the sugar: a sugar is checked as its core
 * alone, where it stands, so it joins the constraint scope its core would, keeps no type of its own
 * a failed inference leaves stale, converts once to what is expected of it, and its mistakes read
 * as about the code written.
 */

import { describe, expect, it } from 'vitest';
import { subjectFlow } from '../../rules/flow/build/flow.test-kit.ts';

describe('a sugar checked as its core', () => {
  it('converts once to the type expected of it', () => {
    const flow = subjectFlow('const r: any(Sendable) = 1..5');
    const converting = flow.blocks.flatMap(({ operations }) =>
      operations.flatMap((operation) =>
        operation.op === 'copy' && operation.fit !== undefined ? [operation.site.kind] : [],
      ),
    );
    expect(converting.filter((site) => site !== 'IntegerLiteral')).toEqual(['Range']);
  });
});
