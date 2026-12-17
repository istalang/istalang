import { describe, expect, it } from 'vitest';
import { textOf } from '../../../foundation/text/span.ts';
import { treeOf } from '../language-service.test-kit.ts';
import { semanticTokensOf } from './semantic-tokens.ts';

/** Each highlighted piece of the module `lines` make, as its text and kind. */
function highlighted(...lines: readonly string[]): readonly (readonly [string, string])[] {
  const tree = treeOf(...lines);
  return semanticTokensOf(tree).map(({ span, type }) => [textOf(tree.source, span), type]);
}

describe('highlighting', () => {
  it('keeps division, a regex containing # and a raw string distinct', () => {
    const tokens = highlighted('fn f(): 8 / /#/.pattern.length()', 'const path = """raw#text"""');
    expect(tokens).toContainEqual(['/', 'operator']);
    expect(tokens).toContainEqual(['/#/', 'regexp']);
    expect(tokens).toContainEqual(['"""raw#text"""', 'string']);
    expect(tokens.map(([, kind]) => kind)).not.toContain('comment');
  });

  it('shows a contextual word as a keyword where it acts as one, and as a name elsewhere', () => {
    expect(highlighted('fn f(from: Pair): new Pair{type: from}')).toEqual([
      ['fn', 'keyword'],
      ['f', 'function'],
      ['from', 'parameter'],
      ['Pair', 'type'],
      ['new', 'keyword'],
      ['Pair', 'type'],
      ['type', 'property'],
      ['from', 'variable'],
    ]);
  });

  it("shows a head's `implements` as a keyword, and the word elsewhere as a name", () => {
    const tokens = highlighted(
      'struct Version implements Stringable { n: Int }',
      'fn implements(implements: Int) -> Int: implements',
    );
    expect(tokens.slice(0, 4)).toEqual([
      ['struct', 'keyword'],
      ['Version', 'struct'],
      ['implements', 'keyword'],
      ['Stringable', 'type'],
    ]);
    expect(tokens).toContainEqual(['implements', 'function']);
    expect(tokens).toContainEqual(['implements', 'parameter']);
  });

  it('shows a shape and a trait alike, as the conditions they are (§8.6)', () => {
    const names = highlighted('shape Priced { price: Int }', 'trait Sized { size: Int }').filter(
      ([text]) => text === 'Priced' || text === 'Sized',
    );
    expect(names).toEqual([
      ['Priced', 'interface'],
      ['Sized', 'interface'],
    ]);
  });

  it("shows a getter's `get` as a keyword, and a function named `get` as a method", () => {
    expect(highlighted('fn get get(self: Box) -> Int: 1', 'fn get(self: Box) -> Int: 2')).toEqual([
      ['fn', 'keyword'],
      ['get', 'keyword'],
      ['get', 'method'],
      ['self', 'parameter'],
      ['Box', 'type'],
      ['->', 'operator'],
      ['Int', 'type'],
      ['1', 'number'],
      ['fn', 'keyword'],
      ['get', 'method'],
      ['self', 'parameter'],
      ['Box', 'type'],
      ['->', 'operator'],
      ['Int', 'type'],
      ['2', 'number'],
    ]);
  });

  it('shows what a name declares, calls or reaches from the syntax around it', () => {
    expect(
      highlighted('@Note{"x"} @Skip', 'fn Box.make<T>(self: Box) -> m.T: self.open(m.f())'),
    ).toEqual([
      ['@', 'decorator'],
      ['Note', 'type'],
      ['"x"', 'string'],
      ['@', 'decorator'],
      ['Skip', 'type'],
      ['fn', 'keyword'],
      ['Box', 'type'],
      ['make', 'method'],
      ['T', 'typeParameter'],
      ['self', 'parameter'],
      ['Box', 'type'],
      ['->', 'operator'],
      ['m', 'namespace'],
      ['T', 'type'],
      ['self', 'variable'],
      ['open', 'method'],
      ['m', 'variable'],
      ['f', 'method'],
    ]);
  });

  it('shows a name given type arguments as the function it names, called or not', () => {
    const shown = highlighted('const f = g(listed<Int>, Box.of<Int>, h<Int>(1))');
    expect(shown.filter(([, type]) => type === 'function' || type === 'method')).toEqual([
      ['g', 'function'],
      ['listed', 'function'],
      ['of', 'method'],
      ['h', 'function'],
    ]);
  });

  it("shows an annotation's struct as a type, qualified or given type arguments (§5.5)", () => {
    const shown = highlighted('@Holds<T> @json.Skip<Int>', 'extern struct S<T>');
    expect(shown.filter(([text]) => text === 'Holds' || text === 'Skip')).toEqual([
      ['Holds', 'type'],
      ['Skip', 'type'],
    ]);
  });

  it("shows a short form's head as the function or method it calls (§6.5)", () => {
    const shown = highlighted('const n = retry(times: 5) pool.submit fetch(id)');
    expect(shown.filter(([, type]) => type === 'function' || type === 'method')).toEqual([
      ['retry', 'function'],
      ['submit', 'method'],
      ['fetch', 'function'],
    ]);
  });

  it("shows a template's tag as what it calls", () => {
    expect(highlighted('const s = m.sql`a` + sql`b`')).toEqual([
      ['const', 'keyword'],
      ['s', 'variable'],
      ['=', 'operator'],
      ['m', 'variable'],
      ['sql', 'method'],
      ['`a`', 'string'],
      ['+', 'operator'],
      ['sql', 'function'],
      ['`b`', 'string'],
    ]);
  });

  it('shows a union, its literal members and a generic pattern as types, their angles as brackets', () => {
    expect(highlighted('fn f<S in "a" | -1>(x: S): match x:', '  case m.Box<S> as b: b')).toEqual([
      ['fn', 'keyword'],
      ['f', 'function'],
      ['S', 'typeParameter'],
      ['in', 'keyword'],
      ['"a"', 'string'],
      ['|', 'operator'],
      ['-', 'operator'],
      ['1', 'number'],
      ['x', 'parameter'],
      ['S', 'type'],
      ['match', 'keyword'],
      ['x', 'variable'],
      ['case', 'keyword'],
      ['m', 'namespace'],
      ['Box', 'type'],
      ['S', 'type'],
      ['as', 'keyword'],
      ['b', 'variable'],
      ['b', 'variable'],
    ]);
  });

  it("shows a template's quotes and text as a string, and its values as code", () => {
    expect(highlighted('const s = `a ${x + 1} b` # done')).toEqual([
      ['const', 'keyword'],
      ['s', 'variable'],
      ['=', 'operator'],
      ['`a ', 'string'],
      ['x', 'variable'],
      ['+', 'operator'],
      ['1', 'number'],
      [' b`', 'string'],
      ['# done', 'comment'],
    ]);
  });
});
