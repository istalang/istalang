/**
 * Proposal 21's two forms of one set (note 3, Rule 4, phase 6b): unions with the same values that
 * only factoring would join keep apart, as `(Int, String) | (Int, Bool)` and `(Int, String | Bool)`
 * do, and a value of either fits where the other is expected, the product split by the member its
 * union part holds when the program runs.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { codesOf, runMain } from '../written-types.test-kit.ts';

/** `calls`, each interpolated, joined by `|` as one String. */
const joined = (calls: readonly string[]) => `\`${calls.map((call) => `\${${call}}`).join('|')}\``;

describe('a product whose part is a union, where the union of its products is expected', () => {
  it('goes in as the product its union part holds, and runs', async () => {
    const declarations = [
      'type S = (Int, String)',
      'type B = (Int, Bool)',
      'fn take(p: S | B) -> String:',
      '  match p:',
      '    case S as s: `s${s.0}${s.1}`',
      '    case B as b: `b${b.0}${b.1}`',
      'fn give(t: (Int, String | Bool)) -> String: take(t)',
      'fn back(p: S | B) -> (Int, String | Bool): p',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = ['give((1, "a"))', 'give((2, true))', 'take(back((3, "c")))'];
    expect(await runMain('String', joined(calls), declarations)).toBe('s1a|b2true|s3c');
  });

  it("splits by a union inside a nested tuple, a shape's field, and two parts in turn", async () => {
    const declarations = [
      'type NS = (Int, (String,))',
      'type NB = (Int, (Bool,))',
      'fn nested(p: NS | NB) -> String:',
      '  match p:',
      '    case NS as s: s.1.0',
      '    case NB as b: `${b.1.0}`',
      'fn nest(t: (Int, (String | Bool,))) -> String: nested(t)',
      'type XI = { x: Int }',
      'type XS = { x: String }',
      'fn field(p: XI | XS) -> String:',
      '  match p:',
      '    case XI as i: `i${i.x}`',
      '    case XS as s: `s${s.x}`',
      'fn shape(t: { x: Int | String }) -> String: field(t)',
      'type P = (Int, Bool | Int)',
      'type Q = (String, Bool)',
      'type R = (String, Int)',
      'fn pair(p: P | Q | R) -> String:',
      '  match p:',
      '    case P: "int"',
      '    case Q: "bool"',
      '    case R: "both"',
      'fn two(t: (Int | String, Bool | Int)) -> String: pair(t)',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = [
      'nest((1, ("a",)))',
      'nest((2, (true,)))',
      'shape(struct{x: 1})',
      'shape(struct{x: "b"})',
      'two((1, true))',
      'two(("c", 2))',
    ];
    expect(await runMain('String', joined(calls), declarations)).toBe('a|true|i1|sb|int|both');
  });

  it('is refused where a product it splits into fits no member', () => {
    expect(codesOf('fn f(t: (Int, String | Bool)) -> (Int, String) | (Int, Int): t')).toEqual([
      checkerDiagnostics.typeMismatch.code,
    ]);
  });

  it('lets overloads take the two forms, a call choosing the one it fits as it is (§6.3)', async () => {
    const declarations = [
      'fn f(t: (Int, String) | (Int, Bool)) -> Int: 1',
      'fn f(t: (Int, String | Bool)) -> Int: 2',
      'fn factored(t: (Int, String | Bool)) -> Int: f(t)',
      'fn distributed(t: (Int, String) | (Int, Bool)) -> Int: f(t)',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    expect(
      await runMain('Int', 'factored((1, "a")) * 10 + distributed((2, true))', declarations),
    ).toBe(21);
  });
});
