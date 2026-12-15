/**
 * Literal types as a hover shows them (docs/proposals/3-union-types.md §4): `none` is `None`, a
 * written singleton is kept, and literal types of one base meeting with no expected type agree on
 * the base. Conversions into unions and literal types' rules are conformance tests
 * (test/conformance/04-types/).
 */

import { describe, expect, it } from 'vitest';
import { hoverCodeAt } from '../written-types.test-kit.ts';

const _baseDecls = [
  'type Status = "draft" | "sent" | "failed"',
  'type Point = { x: Int, y: Int }',
  'struct Pixel { x: Int, y: Int }',
  'struct Email { to: String }',
  'enum Color { Red, Green }',
  'fn toString(self: Email) -> String: "mail:" + self.to',
];

describe('literal types (§4)', () => {
  it('gives `none` type `None` without needing an expected type', () => {
    expect(hoverCodeAt('fn f():', '  const x = no‸ne', '  _ = x')).toEqual(['None']);
  });

  it('retains a written singleton for inferred and explicitly typed constants', () => {
    expect(hoverCodeAt('fn f():', '  const s = "dra‸ft"', '  _ = s')).toEqual(['"draft"']);
    expect(
      hoverCodeAt(
        'type Status = "draft" | "sent"',
        'fn f():',
        '  const s: "draft" = "dra‸ft"',
        '  _ = s',
      ),
    ).toEqual(['"draft"']);
  });

  it('agrees on the base type when values of literal types of one base meet with no expected type', () => {
    expect(
      hoverCodeAt(
        'fn f(c: Bool):',
        '  const k1: "a" = "a"',
        '  const k2: "b" = "b"',
        '  const br‸anch = if c: k1 else: k2',
        '  _ = branch',
      ),
    ).toEqual(['(variable) branch: String']);
  });
});
