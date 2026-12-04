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
import { checkProgram } from '../../../check.ts';
import { codes, gives } from '../../../constructs/narrowing/narrowing.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { successorsOf } from '../../../surface/flow/flow-graph.ts';
import type { FlowBlock, FlowFunction } from '../../../surface/flow/flow-ir.ts';
import { substitutionFor } from '../../../types/parts/substitution.ts';
import type { Type } from '../../../types/type/index.ts';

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

describe('a route an instantiation makes dead', () => {
  const declarations = `${structs}\nfn inc(x: &Int):\n  x += 1`;

  it.each([
    ['a write', 'if s is A: s.a = 1'],
    ['a pass by `&`', 'if s is A: inc(&s.a)'],
  ])('holds no %s through what it narrows, refused as checked', (_, line) => {
    const text = `${declarations}\nfn subject<S: A | B>(s: S):\n  ${line}`;
    expect(codes(text)).toContain(checkerDiagnostics.readOnlyPart.code);
  });

  it('runs no pass of a loop over items an instantiation leaves no value', async () => {
    const total = 'fn total<T: A>(xs: Array<T>) -> Int:\n  let n = 0\n  for x in xs: n += x.a\n  n';
    expect(await gives('`${total<Never>([])}`', `${structs}\n${total}`)).toBe('0');
  });

  it.each([
    ['of `Never`', 'fn first(x: (Int, Int) & T) -> Int: x.0'],
    ['a tuple with a part of none', 'fn first(p: ((Int, Int) & T, Int)) -> Int: p.0.0'],
    ['a struct with a field of none', 'fn first(b: Box<(Int, Int) & T>) -> Int: b.v.0'],
    ['taken apart by a pattern', 'fn first(((x, y), b): ((Int, Int) & T, Int)) -> Int: x'],
  ])('runs no part of a function past a parameter an instantiation leaves %s', async (_, local) => {
    const wrap = `struct Box<V> { v: V }\nfn wrap<T>(t: T) -> Int:\n  ${local}\n  0`;
    expect(await gives('`${wrap<String>("s")}`', wrap)).toBe('0');
  });

  it.each([
    ['of `Never`', '(Int, Int) & T', 'p.0'],
    ['a tuple with a part of none', '((Int, Int) & T, Int)', 'p.0.0'],
  ])('stops past a call an instantiation makes give a value %s', async (_, given, read) => {
    const make = `fn make<T>(t: T) -> ${given}: panic("made")`;
    const use = `fn use<T>(t: T) -> Int:\n  const p = make(t)\n  ${read}`;
    expect(await gives('`${use("s")}`', `${make}\n${use}`)).toMatchObject({
      kind: 'panicked',
      message: 'made',
    });
  });

  it('runs, reading nothing of what it narrows', async () => {
    const subject = 'fn subject<S: A | B>(s: S, on: Bool) -> Int:\n  if on and s is A: s.a else: 0';
    const body = '`${subject(B{b: 1, kind: "b"}, true)}`';
    expect(await gives(body, `${structs}\n${subject}`)).toBe('0');
  });
});
