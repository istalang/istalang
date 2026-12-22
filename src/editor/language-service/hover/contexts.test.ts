/**
 * Hover over a function's context (§6.1): the one it infers, solved, and a clause written as a
 * shape, each as its signature shows it (signatures/signatures.ts).
 */

import { expect, it } from 'vitest';
import { programAt } from '../language-service.test-kit.ts';
import { hoverAt } from './index.ts';

function hover(...lines: readonly string[]) {
  const { program, module, offset } = programAt(...lines);
  return hoverAt(program, module, offset);
}

it('shows the context a function writing no clause infers, solved (§6.1)', () => {
  const shown = hover(
    'fn reads() using{view: Int} -> Int: view',
    'fn sh‸own() -> Int: reads() + 1',
  );
  expect(shown?.code).toEqual(['fn shown() using{ view: Int } -> Int']);
});

it("shows a local function's own inferred context, its helper's needs included (§6.1)", () => {
  const shown = hover(
    'fn reads() using{view: Int} -> Int: view',
    'fn page() -> Int:',
    '  fn helper() -> Int: reads()',
    '  fn hand‸ler() -> Int: helper()',
    '  handler()',
  );
  expect(shown?.code).toEqual(['(variable) handler: sendable fn() using{ view: Int } -> Int']);
});

it('shows a clause written as a shape by the shape, `__caller` left out (§6.1)', () => {
  const shown = hover(
    'shape StateSetup { view: Int }',
    'fn ma‸de() using StateSetup -> Caller?: __caller',
  );
  expect(shown?.code).toEqual(['fn made() using StateSetup -> Caller?']);
});

it("shows a std reactive setup's inferred context by the scope's name (§6.1)", () => {
  const shown = hover(
    "from '/std/reactives' import state, State",
    'fn coun‸ter() -> State<Int>: state(0)',
  );
  expect(shown?.code).toEqual(['fn counter() using{ view: ReactiveScope } -> State<Int>']);
});
