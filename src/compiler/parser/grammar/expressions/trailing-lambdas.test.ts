/**
 * The trees trailing lambdas (§6.5) parse to: the block, declared and short forms after a head,
 * which heads take one, and the hint a label on its own line gets. What a refused short form or a
 * condition's braces report is a conformance test, in
 * test/conformance/06-functions/05-trailing-lambdas/.
 */

import { describe, expect, it } from 'vitest';
import { dumpClean, dumpOf, parseAs } from '../../parse.test-kit.ts';

const awaitingRetry = /^\(Await \(Call retry/u;

describe('trailing lambdas', () => {
  it.each([
    'retry { save(order) }',
    'retry(5) { save(order) }',
    'xs.map { it * 2 }',
    'xs.map { it * 2 }.filter { it > 0 }',
    'getUsers().map { it.name }',
    'opt?.map { it + 1 }',
    'g<Int> { 1 }',
    'g { a } { b }',
    'retry { a; b }',
    'xs.reduce(0) fn(acc, x): acc + x',
    'pairs.map fn((k, v)): k',
    'xs.each fn x: log(x)',
    'retry save(order)',
    'retry(times: 5) save(order)',
    'hold onExit cleanup()',
    'hold onExit { release(item) }',
    'retry items[0].save(x)',
    'retry repo?.save(x)',
    'spawn Job{a: 1}.run()',
    'retry push(&xs, 1)',
    'xs.map double(it)',
  ])('parses %s with no diagnostic', (text) => {
    expect(dumpClean('expression', text).startsWith('NOT CLEAN')).toBe(false);
  });

  it('gives a call its block as the trailing lambda, async where the block awaits', () => {
    expect(dumpClean('expression', 'retry(5) { await save(x) }')).toBe(
      '(Call retry [5] (Lambda braces async _ [] _ (Block [(ExpressionStatement (Await (Call save [x])))])))',
    );
  });

  it('reads the short form as a block of its one call', () => {
    expect(dumpClean('expression', 'retry save(x)')).toBe(
      '(Call retry [] (Lambda short _ [] _ (Block [(ExpressionStatement (Call save [x]))])))',
    );
  });

  it('nests short forms from the right, a trailing block being its call own', () => {
    expect(dumpClean('expression', 'hold onExit { f() }')).toBe(
      '(Call hold [] (Lambda short _ [] _ (Block [(ExpressionStatement (Call onExit [] (Lambda braces _ [] _ (Block [(ExpressionStatement (Call f []))]))))])))',
    );
  });

  it('calls the result of a call with a trailing lambda with the next one', () => {
    expect(dumpClean('expression', 'g { a } { b }')).toBe(
      '(Call (Call g [] (Lambda braces _ [] _ (Block [(ExpressionStatement a)]))) [] (Lambda braces _ [] _ (Block [(ExpressionStatement b)])))',
    );
  });

  it('awaits the whole short form, as prefix `await` does', () => {
    expect(dumpClean('expression', 'await retry fetch(id)')).toMatch(awaitingRetry);
  });

  it.each([
    ['Point{x: 1}', 'StructLiteral'],
    ['math.Point{x: 1}', 'StructLiteral'],
    ['Pair<Int>{first: 1}', 'StructLiteral'],
  ])('reads %s, after a PascalCase name, as a struct literal', (text, kind) => {
    expect(dumpClean('expression', text).startsWith(`(${kind}`)).toBe(true);
  });

  it.each(['[a b]', '[a 1]', '[a b < c]'])('leaves %s a plain missing comma', (text) => {
    expect(dumpOf(parseAs('expression', text))).not.toContain('Lambda');
  });

  it('takes a short form in a list, where a comma is likely missing', () => {
    expect(dumpOf(parseAs('expression', '[a b(c)]'))).toContain('(Lambda short');
  });

  it('starts nothing on the next line of a list', () => {
    expect(dumpClean('expression', '[a\n  b(c)]')).toBe('(ArrayLiteral [a (Call b [c])])');
  });

  it('suggests a block after a label on its own line', () => {
    const [diagnostic] = parseAs('statement', 'retry:\n    save(order)').diagnostics;
    expect(diagnostic?.message).toContain("'retry { … }'");
  });
});
