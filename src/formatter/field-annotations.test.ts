/**
 * Formatting annotated fields (§5.5): each annotation of a field, a struct's or a variant's, stands
 * on a line of its own above the field, a blank line between it and the field before; a field list
 * holding one is never written on one line, and the output is a fixpoint.
 */

import { describe, expect, it } from 'vitest';
import { lines } from './format.test-kit.ts';
import { formatText } from './format.ts';

/** `text` formatted, then that output formatted again: a fixpoint gives the same text twice. */
function formattedTwice(text: string): readonly (string | undefined)[] {
  const output = formatText(text);
  return [output, output === undefined ? undefined : formatText(output)];
}

describe('annotated fields', () => {
  it('stand below their annotations, one per line, a blank line before them', () => {
    const expected = lines(
      'struct User:',
      '  @PrimaryKey',
      '  id: Int',
      '  email: String',
      '',
      '  @Unique',
      '  @Column{"x"}',
      '  name: String',
    );
    const text = lines(
      'struct User:',
      '  @PrimaryKey id: Int',
      '  email: String',
      '  @Unique @Column{"x"} name: String',
    );
    expect(formattedTwice(text)).toEqual([expected, expected]);
  });

  it('break a one-line braced struct into an indented one', () => {
    const expected = lines(
      'struct D:',
      '  zeta: Int',
      '',
      '  @JsonName{"Mid"}',
      '  mid: Int',
      '  alpha: Int',
    );
    const text = 'struct D { zeta: Int, @JsonName{"Mid"} mid: Int, alpha: Int }\n';
    expect(formattedTwice(text)).toEqual([expected, expected]);
  });

  it("break a variant's fields one per line", () => {
    const expected = lines(
      'enum Event:',
      '  Typed(',
      '    kind: String',
      '',
      '    @JsonName{"_type"}',
      '    tag: String',
      '  )',
      '  Other',
    );
    const text = 'enum Event { Typed(kind: String, @JsonName{"_type"} tag: String), Other }\n';
    expect(formattedTwice(text)).toEqual([expected, expected]);
  });

  it('take no blank line after a docstring, which is no field before them', () => {
    const expected = lines(
      'struct S:',
      '  """doc"""',
      '  @A',
      '  a: Int',
      '  b: Int',
      '',
      'struct A',
    );
    const text = lines('struct S:', '  """doc"""', '  @A a: Int', '  b: Int', '', 'struct A');
    expect(formattedTwice(text)).toEqual([expected, expected]);
  });

  it('keep fields without annotations as they were', () => {
    const text = 'struct P { x: Int, y: Int }\n';
    expect(formattedTwice(text)).toEqual([text, text]);
  });

  it('refuse a module with an annotation after its field', () => {
    expect(formatText('struct P { x: Int @Note }\n')).toBeUndefined();
  });
});
