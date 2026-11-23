/**
 * A blocking reference on a return path prevents closing the whole mutual group (§4.6).
 * A reference leaving that group can still report its target's own diagnostic in written order.
 */

import { describe, expect, it } from 'vitest';
import { reportedNothing } from '../../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { lines } from '../../../../parser/parse.test-kit.ts';
import { reported } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

describe('the labelled component of an alias', () => {
  it('accepts a blocking reference to a declaration outside the mutual group', () => {
    expect(
      reported(lines('type A = Array<B>', 'type B = A | keyof(C)', 'type C = { x: Int }')),
    ).toEqual(reportedNothing);
  });

  it('rejects the same blocking reference once its target returns to the group', () => {
    expect(
      reported(lines('type A = Array<B>', 'type B = A | keyof(C)', 'type C = { x: B }')),
    ).toEqual({
      codes: new Array<number>(3).fill(checkerDiagnostics.aliasCycle.code),
      spanTexts: ['A', 'B', 'C'],
    });
  });

  it('reports both errors in separate downstream components in written order', () => {
    expect(
      reported(
        lines(
          'type A<T> = Array<A<T> | B<Int> | C<T>>',
          'type B<T> = B<T>',
          'type C<T> = Array<C<Bool>>',
        ),
      ),
    ).toEqual({
      codes: [checkerDiagnostics.aliasCycle.code, checkerDiagnostics.irregularAlias.code],
      spanTexts: ['B', 'C'],
    });
  });
});
