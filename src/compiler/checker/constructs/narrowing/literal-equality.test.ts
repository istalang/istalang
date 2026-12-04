/**
 * `==` and `!=` against a literal narrow as `is` and `is not` do (proposal 22 decision 37, §11.3):
 * where `k == "a"` holds, `k` reads as the meet of its type with `"a"`, and where it fails as the
 * difference, whichever side the literal stands on.
 */

import { describe, expect, it } from 'vitest';
import { codes, fn, gives, typeMismatch } from './narrowing.test-kit.ts';

const status = 'type Status = "draft" | "sent"\n';

describe('a comparison with a literal narrows', () => {
  it.each([
    ['k: Status', '"draft"', 'if k == "draft": k else: "draft"'],
    ['k: Status', '"sent"', 'if k == "draft": "sent" else: k'],
    ['k: Status', '"sent"', 'if k != "draft": k else: "sent"'],
    ['k: Status', '"draft"', 'if k != "draft": "draft" else: k'],
    ['k: Status', '"draft"', 'if "draft" == k: k else: "draft"'],
    ['n: Int | String', 'Int', 'if n == 1: n else: 0'],
    ['n: Int | String', 'String', 'if n != 1: "x" else: `${n + 1}`'],
  ])('%s, giving %s: %s', (params, result, body) => {
    expect(codes(`${status}${fn(params, result, body)}`)).toEqual([]);
  });

  it('leaves the other values where it holds the literal’s difference', () => {
    expect(
      codes(`${status}${fn('k: Status', '"draft"', 'if k == "draft": "draft" else: k')}`),
    ).toEqual([typeMismatch]);
  });

  it('narrows nothing across a numeric conversion, which compares `1.0`', () => {
    expect(codes(fn('n: Float', 'Float', 'if n == 1: n else: 0.0'))).toEqual([]);
    expect(codes(fn('n: Float?', 'Float', 'if n == 1: n else: 0.0'))).toEqual([typeMismatch]);
  });

  it('narrows nothing against a value that isn’t one', () => {
    const body = 'if k == other: k else: "draft"';
    expect(codes(`${status}${fn('k: Status, other: String', '"draft"', body)}`)).toEqual([
      typeMismatch,
    ]);
  });

  it('runs both routes', async () => {
    const declarations = `${status}fn f(k: Status) -> String:\n  if k == "draft": k else: \`was \${k}\``;
    expect(await gives('`${f("draft")} ${f("sent")}`', declarations)).toBe('draft was sent');
  });
});
