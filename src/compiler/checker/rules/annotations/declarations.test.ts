/**
 * A type's declaration annotations (§5.5), asked by the type: what its declaration carries, as
 * written, whatever instance asks; none for a type whose declaration carries none.
 */

import { expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { checkedApart, parameterTypesOf } from '../../check.test-kit.ts';
import { typeText } from '../../types/text/type-text.ts';

const source = `
struct Table { name: String }
struct Tag<T>
@Table{"users"}
struct User { id: Int }
@Tag<T>
struct Box<T> { item: T }
struct Plain { n: Int }
fn types(user: User, ints: Box<Int>, texts: Box<String>, plain: Plain, result: Result<Int, String>, items: Array<Int>): ()
`;
const program = stdProgramOf({ 'main.ista': source });
const checker = checkedApart(program);

/** The annotations `types`' parameter at `index` declares, each as its type's text. */
function declaredOn(index: number): readonly string[] {
  const type = parameterTypesOf(checker, program, 'types')[index];
  return type?.kind === 'nominal'
    ? checker.annotations.ofDeclarationOf(type).map((annotation) => typeText(annotation.type))
    : [];
}

it("are a struct's and an enum's, as written", () => {
  expect(declaredOn(0)).toEqual(['Table']);
  expect(declaredOn(4)).toEqual(['MustUse']);
});

it("are an extern type's, from its declaration in the std", () => {
  expect(declaredOn(5)).toEqual(['UnboundedSize']);
});

it('are the same for every instance, their type parameters unsubstituted', () => {
  expect(declaredOn(1)).toEqual(['Tag<T>']);
  expect(declaredOn(2)).toEqual(declaredOn(1));
});

it('are none for a declaration carrying none', () => {
  expect(declaredOn(3)).toEqual([]);
});
