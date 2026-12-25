/**
 * A branch or case an instantiation makes dead is reached by no path of the instance's flow, so
 * nothing of it is lowered (lowering's flow/layout.ts writes reached blocks only): the part it
 * reads, which the instance types `Never`, is never read. Checked generically, the same branch is
 * reached (the controls).
 */

import { describe, expect, it } from 'vitest';
import { nodesReachedFrom } from '../../../../../foundation/structures/graphs/reachable.ts';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { programModule } from '../../../../program/modules.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { bodyOf } from '../../../../syntax/tree/index.ts';
import { parameterTypesOf } from '../../../check.test-kit.ts';
import { successorsOf } from '../../../surface/flow/flow-graph.ts';
import type { FlowBlock, FlowFunction } from '../../../surface/flow/flow-ir.ts';
import { substitutionFor } from '../../../types/parts/substitution-building.ts';
import type { Type } from '../../../types/type/index.ts';
import { checkProgram } from '../../program/program-checking.ts';

const structs = [
  'struct Point { x: Int, y: Int }',
  'struct A { a: Int, kind: "a" }',
  'struct B { b: Int, kind: "b" }',
].join('\n');
const shapes = `${structs}\nfn given(point: Point, nothing: None, a: A, b: B): ()`;

/**
 * The fields the flow of `subject`, declared in `declaration`, reads on a path from its start:
 * as checked where `argument` is undefined, else instantiated with `argument` for its one type
 * parameter, a type `given` takes by its parameter's name.
 */
function fieldsReached(declaration: string, argument?: string): readonly string[] {
  const program = stdProgramOf({ 'main.ista': `${shapes}\n${declaration}` });
  const checker = checkProgram(program);
  const { tree } = programModule(program, idOf('main.ista'));
  const subject = tree.root.items.find(
    (item): item is FunctionDeclaration =>
      item.kind === 'FunctionDeclaration' && item.name.text === 'subject',
  );
  const body = subject === undefined ? undefined : checker.bodyOf(subject);
  const block = subject === undefined ? undefined : bodyOf(tree, subject);
  if (subject === undefined || body === undefined || block === undefined) {
    throw new Error('The fixture declares `subject`.');
  }
  const given = ['point', 'nothing', 'a', 'b'];
  const typed = parameterTypesOf(checker, program, 'given');
  const type: Type | undefined =
    argument === undefined ? undefined : typed[given.indexOf(argument)];
  const read =
    type === undefined
      ? body
      : body.instantiated(substitutionFor(subject.typeParameters, [type]), checker);
  return fieldsReadIn(read.flowOf(block, checker));
}

/** The names of the fields `flow` reads in the blocks a path from its start reaches. */
function fieldsReadIn(flow: FlowFunction): readonly string[] {
  const reached = nodesReachedFrom([0], (block) =>
    successorsOf((flow.blocks[block] as FlowBlock).exit),
  );
  return [...reached].flatMap((block) =>
    (flow.blocks[block] as FlowBlock).operations.flatMap((operation) =>
      operation.op === 'read' &&
      operation.part.kind === 'step' &&
      typeof operation.part.step === 'object' &&
      operation.part.step.kind === 'field'
        ? [operation.part.step.name]
        : [],
    ),
  );
}

describe('a branch an instantiation makes dead', () => {
  const isA = 'fn subject<S: A | B>(s: S) -> Int:\n  if s is A: s.a else: 0';

  it.each([
    ['an `is` type test', isA, 'b', 'a'],
    [
      'a `match` case',
      'fn subject<S: A | B>(s: S) -> Int:\n  match s:\n    case A: s.a\n    case B: 0',
      'b',
      'a',
    ],
    [
      'a literal test of a field',
      'fn subject<S: A | B>(s: S) -> Int:\n  if s.kind is "a": s.a else: 0',
      'b',
      'a',
    ],
    [
      '`==` of a field with a literal',
      'fn subject<S: A | B>(s: S) -> Int:\n  if s.kind == "a": s.a else: 0',
      'b',
      'a',
    ],
    [
      'a literal case of a field',
      'fn subject<S: A | B>(s: S) -> Int:\n  match s.kind:\n    case "a": s.a\n    case _: 0',
      'b',
      'a',
    ],
    ['`is not`', 'fn subject<S: A | B>(s: S) -> Int:\n  if s is not B: s.a else: 0', 'b', 'a'],
    [
      '`and` of a test it decides false',
      'fn subject<S: A | B>(s: S, on: Bool) -> Int:\n  if on and s is A: s.a else: 0',
      'b',
      'a',
    ],
    [
      '`or` of a test it decides true',
      'fn subject<S: A | B>(s: S, on: Bool) -> Int:\n  if s is B or on: 0 else: s.a',
      'b',
      'a',
    ],
    ['an optional chain on `none`', 'fn subject<T: Point?>(t: T) -> Int?: t?.x', 'nothing', 'x'],
    [
      '`?` on `none`',
      'fn subject<T: Point?>(t: T) -> Int?:\n  const p = t?\n  p.x',
      'nothing',
      'x',
    ],
    [
      '`is none` holding',
      'fn subject<T: Point?>(t: T) -> Int:\n  if t is none: 0 else: t.x',
      'nothing',
      'x',
    ],
  ])('reads nothing of it at the instance: %s', (_, declaration, argument, field) => {
    expect(fieldsReached(declaration, argument)).not.toContain(field);
  });

  it.each([
    ['an `is` type test', isA, 'a'],
    ['an optional chain', 'fn subject<T: Point?>(t: T) -> Int?: t?.x', 'x'],
  ])('is reached as checked, generically: %s', (_, declaration, field) => {
    expect(fieldsReached(declaration)).toContain(field);
  });

  it('is reached at an instance it holds for (control)', () => {
    expect(fieldsReached(isA, 'a')).toContain('a');
  });
});
