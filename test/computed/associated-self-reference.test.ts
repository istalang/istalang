/**
 * An associated type can't refer to itself unless its body is a type `match` (§5.2, §4.6):
 * one whose body reaches its own use again through an instantiation, as a mapped struct type over
 * a recursive struct's fields does, is the error type wherever it is reached, reported where an
 * instantiation reaching it is written, a written type's or one a call infers, instead of being
 * expanded without end (tracker B32, the form builder's `Group<S>.Data` before it became a type
 * `match`).
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../src/compiler/binder/bind.test-kit.ts';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { diagnosedAt } from '../../src/compiler/compile.test-kit.ts';
import { codesOf } from '../written-types.test-kit.ts';

/** A form model whose `Group<S>.Data` is written with `body`, over a struct holding itself. */
function model(body: readonly string[]): readonly string[] {
  return [
    'trait Node:',
    '  type Data',
    'struct Field<T>:',
    '  value: T?',
    '  type Data = T',
    'struct List<R: Node>:',
    '  rows: Array<R>',
    '  type Data = Array<R.Data>',
    'struct Group<S: { [_]: Node }>:',
    '  fields: S',
    ...body,
    'struct Category:',
    '  name: Field<String>',
    '  children: List<Group<Category>>',
  ];
}

/** A generic function giving a group's `Data`, so a call infers the instantiation reaching it. */
const dataOf = ['fn dataOf<S: { [_]: Node }>(g: Group<S>) -> Group<S>.Data:', '  panic("never")'];

/** The codes checking `lines` reports, and their messages. */
function reportedMessages(...lines: readonly string[]) {
  const { diagnostics } = diagnosedAt(stdProgramOf({ main: lines.join('\n') }), 'main');
  return {
    codes: diagnostics.map((diagnostic) => diagnostic.code),
    messages: diagnostics.map((diagnostic) => diagnostic.message),
  };
}

describe('an associated type reaching itself through an instantiation', () => {
  it('is a recursive type when its body is a type match', () => {
    const declarations = model([
      '  type Data = match S:',
      '    case _: { [F in keyof(S)]: S[F].Data }',
    ]);
    expect(
      codesOf(
        ...declarations,
        ...dataOf,
        'fn f(d: Group<Category>.Data) -> Int: d.children.length()',
        'fn h(g: Group<Category>) -> Group<Category>.Data:',
        '  dataOf(g)',
      ),
    ).toEqual([]);
  });
});

describe('an associated type `match` naming no type', () => {
  it.each([
    ['on a type with no parameters', 'struct Bad:', 'Bad.Data', "'Bad.Data'"],
    ['on a generic type', 'struct Bad<T>:', 'Bad<Int>.Data', "'Bad<Int>.Data'"],
  ])('is reported %s, spelled as written', (_case, owner, written, spelled) => {
    const { codes, messages } = reportedMessages(
      owner,
      '  x: Int',
      '  type Data = match Int:',
      `    case Int: ${written}`,
      `fn f(x: ${written}) -> Int: 0`,
    );
    expect(codes).toContain(checkerDiagnostics.aliasCycle('' as never, '').code);
    expect(messages.every((message) => message.includes(spelled))).toBe(true);
  });
});
