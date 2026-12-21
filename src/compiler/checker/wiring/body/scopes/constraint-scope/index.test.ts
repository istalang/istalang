/**
 * The constraint scope (docs/work/done/variance-inference/i2-scope.md): whatever path a call or literal
 * takes, every member of its scope settles, so a call that can't be made reports its arguments as
 * they settled and leaves their own checks in place, and no record keeps a variable.
 */

import { describe, expect, it } from 'vitest';
import {
  invalidPrograms,
  runPrograms,
} from '../../../../../../../test/conformance/harness/tree.ts';
import { longTestTimeout } from '../../../../../../../test/timeouts.ts';
import { stdProgramOf } from '../../../../../binder/bind.test-kit.ts';
import { programModule } from '../../../../../program/modules.ts';
import { idOf } from '../../../../../program/program.test-kit.ts';
import { functionsOf } from '../../../../../syntax/declarations/field-defaults.ts';
import type { Expression } from '../../../../../syntax/expressions/index.ts';
import type { SyntaxNode } from '../../../../../syntax/tree/index.ts';
import { nodesUnder } from '../../../../../syntax/tree/traversal.ts';
import { diagnosedMain } from '../../../../check.test-kit.ts';
import { expressionHandlers } from '../../../../constructs/expressions/expressions.ts';
import { mentionsAnyVariable } from '../../../../types/inference/variables.ts';
import { checkProgram } from '../../../program/program-checking.ts';

const declarations = [
  'fn id<T>(x: T) -> T: x',
  'fn empty<U>() -> Array<U>: []',
  'struct Box<X> { value: X }',
  'struct Envelope<T> { box: Box<T>, other: T }',
  'struct Pair<T> { a: T, b: T }',
  'struct Two<T, U> { a: T, b: U }',
  'struct Plain { a: Int }',
  'struct EmptyStruct {}',
  'fn foo(s: String) -> Int: 0',
];

/** The messages checking `body`, a function's, after the declarations above reports. */
function messagesOf(body: string): readonly string[] {
  const text = [...declarations, `fn f() -> Int: ${body}`].join('\n');
  return diagnosedMain(text).diagnostics.map(({ message }) => message);
}

describe('a local read while a scope is open', () => {
  const owning = [
    'fn g<A>(ys: &Array<A>, a: A) -> Int: 0',
    'fn outer(a: Int, b: Int, c: Int) -> Int: a',
    'fn f() -> Int:',
    '  let xs = []',
  ];

  it('has one owner: a choice made now reads the call so far, and a later use is its error', () => {
    const body = '  outer(g(&xs, "s"), xs[0].length(), g(&xs, 1))';
    const { diagnostics } = diagnosedMain([...owning, body].join('\n'));
    expect(diagnostics.map(({ message }) => message)).toEqual([
      expect.stringContaining('This use gives 1, where an earlier use gave "s"'),
    ]);
  });
});

describe('a call that can’t be made', () => {
  it('reports its arguments as their scope settled them', () => {
    expect(messagesOf('foo(id(1))')).toEqual(['Expected String, found Int.']);
    expect(messagesOf('foo([1])')).toEqual(['Expected String, found Array<Int>.']);
    expect(messagesOf('foo(Pair{a: 1, b: 2})')).toEqual(['Expected String, found Pair<Int>.']);
  });

  it('still makes the checks of what it was given', () => {
    const messages = messagesOf('foo(Pair{a: 1})');
    expect(messages).toContain("Pair<Int> needs a value for 'b'.");
    expect(messages).toContain('Expected String, found Pair<Int>.');
  });

  it('settles what only it would have bounded to the error type, reporting nothing more', () => {
    expect(messagesOf('foo(empty())')).toEqual(['Expected String, found Array<?>.']);
    expect(messagesOf('foo(id(empty()))')).toEqual(['Expected String, found Array<?>.']);
  });
});

describe('a literal naming its type, where no scope is open', () => {
  it('abandons refused or mismatched items and records solved field and spread types on failure', () => {
    expect(messagesOf('{ _ = Plain{...empty()}; 0 }')).toEqual(['Expected Plain, found Array<?>.']);
    expect(messagesOf('{ _ = Plain{a: empty()}; 0 }')).toEqual(['Expected Int, found Array<?>.']);
    expect(messagesOf('{ _ = Envelope{box: empty(), other: 1}; 0 }')).toEqual([
      'Expected Box<Int>, found Array<?>.',
    ]);
    expect(messagesOf('{ _ = Pair{a: 1, b: 2, bad: empty()}; 0 }')).toEqual([
      "Pair has no field 'bad'.",
    ]);
    expect(messagesOf('{ _ = Pair{a: 1, b: 2, ...empty()}; 0 }')).toEqual([
      'A spread comes first, and only once.',
    ]);
    expect(messagesOf('{ _ = Ok{value: empty()}; 0 }')).toEqual([
      "A variant is built by calling it, as in 'Ok(…)', not by naming its fields in braces or a block (§5.3).",
    ]);
    expect(messagesOf('{ _ = EmptyStruct{a: empty()}; 0 }')).toEqual([
      'EmptyStruct has no fields, so it is written bare: EmptyStruct.',
    ]);
    expect(
      messagesOf('{ const u: Two<Int, Int> | Two<String, String> = Two{a: Box{value: 1}}; 0 }'),
    ).toEqual(['Expected Two<Int, Int> | Two<String, String>, found Two<Box<Int>, ?>.']);

    const program = stdProgramOf({
      'main.ista': [
        ...declarations,
        'fn f():',
        '  const u: Two<Int, Int> | Two<String, String> = Two{a: Box{value: 1}}',
        '  _ = id(Two{a: Box{value: 1}, bad: 1})',
      ].join('\n'),
    });
    const checker = checkProgram(program);
    const { tree } = programModule(program, idOf('main.ista'));
    for (const declaration of functionsOf(tree.root)) {
      const body = checker.bodyOf(declaration);
      const leaked = nodesUnder(tree, declaration)
        .filter((node) => node.kind === 'StructLiteral')
        .flatMap((node) => body?.literalFieldsOf(node) ?? [])
        .filter((field) => mentionsAnyVariable(field.type));
      expect(leaked).toEqual([]);
    }
  });
});

describe('a placeholder', () => {
  it('of a call that can\u2019t be made is checked against what it didn\u2019t take, once', () => {
    expect(messagesOf('foo(fn x: x)')).toEqual([
      'Expected String, found sendable fn(?) -> ?.',
      "The type of 'x' can't be inferred: write it, or pass the lambda where a function type is expected.",
    ]);
  });
});

describe('settling', () => {
  it('leaves no variable in what another settles to when it can\u2019t be inferred', () => {
    expect(messagesOf('id(empty())[0]')).toEqual([
      "Can't infer 'U' for 'empty'; give the type arguments explicitly.",
    ]);
  });
});

describe('records', () => {
  /** Whether `node` is an expression, whose type a body records. */
  const isExpression = (node: SyntaxNode): node is Expression =>
    Object.hasOwn(expressionHandlers, node.kind);

  it('never keep a variable, over the corpus', { timeout: longTestTimeout }, () => {
    for (const { text } of [...runPrograms, ...invalidPrograms]) {
      const program = stdProgramOf({ 'main.ista': text });
      const checker = checkProgram(program);
      const { tree } = programModule(program, idOf('main.ista'));
      for (const declaration of functionsOf(tree.root)) {
        const body = checker.bodyOf(declaration);
        const open = nodesUnder(tree, declaration)
          .filter(isExpression)
          .filter((node) =>
            [body?.typeOf(node), body?.expectedOf(node)].some(
              (type) => type !== undefined && mentionsAnyVariable(type),
            ),
          );
        expect(open.map((node) => node.kind)).toEqual([]);
      }
    }
  });
});
