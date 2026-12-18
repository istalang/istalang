/**
 * Documents in step by version, over any JSON value, integers beyond 2^53 among them: the patch
 * from one to another, sent as text, applies on the version it was made from and gives the other;
 * on any other version, or when it doesn't apply, it gives none.
 */

import fc from 'fast-check';
import { decodeJson, encodeJson } from 'istalang/json';
import { describe, expect, it } from 'vitest';
import { accepted, applied, canonical, diff } from './document.ts';

/** JSON values whose integers reach past what a double holds exactly. */
const json = fc.letrec((tie) => ({
  value: fc.oneof(
    { depthSize: 'small' },
    fc.constant(null),
    fc.boolean(),
    fc.string(),
    fc.integer(),
    fc.bigInt({ min: -(2n ** 70n), max: 2n ** 70n }),
    fc.array(tie('value'), { maxLength: 5 }),
    fc.dictionary(fc.string(), tie('value'), { maxKeys: 5 }),
  ),
})).value;

describe('a document kept in step', () => {
  it('moves to the other by the patch between them, sent as text', () => {
    fc.assert(
      fc.property(json, json, (from, to) => {
        const [before, after] = [canonical(from), canonical(to)];
        const patch = decodeJson(encodeJson(diff(before, after))) as ReturnType<typeof diff>;
        expect(applied(before, patch)).toEqual(after);
        expect(encodeJson(applied(before, patch))).toBe(encodeJson(to));
      }),
    );
  });

  it('keeps an integer past 2^53 exact through its text', () => {
    const big = 2n ** 64n + 1n;
    const patch = diff(canonical({ n: 1 }), canonical({ n: big }));
    expect(applied(canonical({ n: 1 }), decodeJson(encodeJson(patch)) as typeof patch)).toEqual({
      n: big,
    });
  });

  it('accepts a patch only on the version it was made from', () => {
    const stored = { version: 3, document: canonical({ a: 1 }) };
    const patch = diff(stored.document, canonical({ a: 2 }));
    expect(accepted(stored, 3, patch)).toEqual({ version: 4, document: { a: 2 } });
    expect(accepted(stored, 2, patch)).toBeUndefined();
  });

  it("gives none for a patch that doesn't apply, the document as it was", () => {
    const document = canonical({ a: [1] });
    expect(applied(document, [{ op: 'remove', path: '/document/b' }])).toBeUndefined();
    expect(
      applied(document, [{ op: 'add', path: '/document/__proto__/polluted', value: 1 }]),
    ).toBeUndefined();
    expect(document).toEqual({ a: [1] });
  });
});
