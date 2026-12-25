/** The function an operator calls, reached from its token (navigation/operators.ts). */

import { describe, expect, it } from 'vitest';
import { stdModuleId } from '../../../compiler/program/module-ids.ts';
import { programModule } from '../../../compiler/program/modules.ts';
import { idOf } from '../../../compiler/program/program.test-kit.ts';
import { extentIn } from '../../../compiler/syntax/tree/traversal.ts';
import { navigable } from './navigation.test-kit.ts';
import { operatorAt } from './operators.ts';

const condition = `
struct Expr { text: String }
struct Money { cents: Int }
struct Purse { held: Array<Money> }
fn op_equal(self: Expr, value: Int) -> Expr: self
fn op_less(self: Expr, value: Int) -> Expr: self
fn op_greater(self: Expr, value: Int) -> Expr: self
fn op_and(self: Expr, other: Expr) -> Expr: self
fn op_not(self: Expr) -> Expr: self
fn op_add(left: Money, right: Money) -> Money: left
fn op_negate(money: Money) -> Money: money
fn op_compare(left: Money, right: Money) -> Int: 0
fn includes(self: Purse, money: Money) -> Bool: true
`;

/** The names of the functions `operator`, written in `body`, reaches from its start and its end. */
function reachedFrom(body: string, operator: string): readonly (readonly string[])[] {
  const text = `${condition}fn f(c: Expr, m: Money, purse: Purse, flag: Bool):\n  let sum = m\n  _ = ${body}\n  sum += m\n`;
  const { program } = navigable({ main: text });
  const start = text.indexOf(operator, text.indexOf('let sum'));
  return [start, start + operator.length].map((offset) =>
    (operatorAt(program, idOf('main'), offset)?.declarations ?? []).map(({ name }) =>
      name.kind === 'Identifier' ? name.text : '',
    ),
  );
}

describe('the function an operator calls', () => {
  it.each([
    ['m + m', ' + ', 'op_add'],
    ['-m', '-', 'op_negate'],
    ['m < m', ' < ', 'op_compare'],
    ['m in purse', ' in ', 'includes'],
    ['m', ' += ', 'op_add'],
  ])('is reached from the operator of `%s`', (body, operator, name) => {
    expect(reachedFrom(body, operator.trim())).toEqual([[name], [name]]);
  });

  it.each([
    ['c == 1', '==', 'op_equal'],
    ['c != 1', '!=', 'op_equal'],
    ['3 < c', '<', 'op_greater'],
    ['c and c', 'and', 'op_and'],
    ['(flag or c) and c', 'and', 'op_and'],
    ['not c', 'not', 'op_not'],
    ['1 > c == 2', '>', 'op_less'],
    ['1 > c == 2', '==', 'op_equal'],
  ])('is a recording type’s own in `%s`', (body, operator, name) => {
    expect(reachedFrom(body, operator)).toEqual([[name], [name]]);
  });

  it('is none for a built-in operator', () => {
    expect(reachedFrom('m == m', '==')).toEqual([[], []]);
    expect(reachedFrom('flag and flag', 'and')).toEqual([[], []]);
  });

  describe('of an assignment', () => {
    const one =
      'fn op_setIndex<K in "a" | "b">(self: &Row, key: K, value: Int): self.last = value\n';
    const other = 'fn op_setIndex<K in "a" | "b">(self: &Row, key: K, value: String): ()\n';
    /** The parameter list of each function the `=` of `statement` reaches, as written. */
    const writers = (declared: string, statement: string) => {
      const text = `struct Row { last: Int }\n${declared}fn f(d: &Row, n: &Int): ${statement}\n`;
      const { program } = navigable({ main: text });
      const at = text.indexOf(' = ', text.indexOf('fn f(')) + 1;
      return (operatorAt(program, idOf('main'), at)?.declarations ?? []).map(({ module, name }) => {
        const { tree } = programModule(program, module);
        const { start } = extentIn(tree, name);
        const source = tree.source.text;
        return source.slice(start, source.indexOf(')', start) + 1);
      });
    };
    const written = (value: string) =>
      `op_setIndex<K in "a" | "b">(self: &Row, key: K, value: ${value})`;

    it.each([
      ['one takes', one, 'd.a = 2', ['Int']],
      ['its value chooses', one + other, 'd.a = 2', ['Int']],
      ['its value chooses', one + other, 'd["a"] = "x"', ['String']],
      ['each part chooses', one + other, '(d.a, d.b) = (1, "x")', ['Int', 'String']],
    ])('is the `op_setIndex` %s', (_, declared, statement, values) => {
      expect(writers(declared, statement)).toEqual(values.map(written));
    });

    it('is none where it writes a variable', () => {
      expect(writers(one, 'n = 2')).toEqual([]);
    });
  });

  it('is the one std declares, on primitives', () => {
    const text = 'fn f(n: Int) -> Int: n + 1\n';
    const { program } = navigable({ main: text });
    const [declared] = operatorAt(program, idOf('main'), text.indexOf('+'))?.declarations ?? [];
    expect(declared?.module).toBe(stdModuleId('math'));
    expect(programModule(program, stdModuleId('math')).tree.source.text).toContain('op_add');
  });
});
