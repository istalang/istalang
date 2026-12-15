/**
 * The optional join as a hover shows it (docs/spec/ §4.2, §10.4;
 * docs/work/done/variance-inference/design.md §5): values that may be `none` agree on the optional
 * of what the others agree on, spelled by the aliases written. How the join checks and runs is a
 * conformance test (test/conformance/04-types/02-unions/).
 */

import { describe, expect, it } from 'vitest';
import { hoverCodeAt, spelledTypeOf } from '../written-types.test-kit.ts';

describe('the optional join, as a hover shows it (§4.2)', () => {
  it('joins `T` and `none` into `T?` in either order', () => {
    expect(hoverCodeAt('fn f(c: Bool):', '  const x‸ = if c: 1 else: none', '  _ = x')).toEqual([
      '(variable) x: Int?',
    ]);
    expect(hoverCodeAt('fn f(c: Bool):', '  const x‸ = if c: none else: 1', '  _ = x')).toEqual([
      '(variable) x: Int?',
    ]);
  });

  it('spells a joined literal union and a written optional by their aliases', () => {
    const decls = [
      'type Status = "draft" | "sent"',
      'type MaybeString = String?',
      'fn keepStatus(a: Bool, b: Bool, s: Status, d: "draft"):',
      '  if a: d elif b: none else: s',
      'fn keepAlias(a: Bool, b: Bool, k: "a", m: MaybeString):',
      '  if a: k elif b: m else: none',
    ];
    expect(
      hoverCodeAt(
        ...decls,
        'fn check(s: Status, d: "draft", m: MaybeString):',
        '  const x‸ = keepStatus(true, false, s, d)',
        '  _ = (x, m)',
      ),
    ).toEqual([`(variable) x: ${spelledTypeOf('Status?', decls)}`]);
    expect(
      hoverCodeAt(
        ...decls,
        'fn check(s: Status, d: "draft", m: MaybeString):',
        '  const y‸ = keepAlias(true, false, "a", m)',
        '  _ = (y, s, d)',
      ),
    ).toEqual(['(variable) y: MaybeString = String?']);
  });

  it("joins a field comprehension's items as `String?`", () => {
    const decls = [
      'struct OneField { a: Int }',
      'struct TwoFields { a: Int, b: Int }',
      'struct NoneFirst { a: None, b: Int }',
      'fn keysOrNone<S: {}>(s: S, c: Bool):',
      '  [for k, v in ...s: if c: k else: none]',
    ];
    expect(
      hoverCodeAt(
        ...decls,
        'fn check(s: OneField, c: Bool):',
        '  const xs‸ = [for k, v in ...s: if c: k else: none]',
        '  _ = xs',
      ),
    ).toEqual(['(variable) xs: Array<String?>']);
  });

  it('keeps `spelledTypeOf` untouched', () => {
    expect(spelledTypeOf('Int?')).toBe('Int?');
  });
});
