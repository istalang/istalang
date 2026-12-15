/**
 * Settling a call's type arguments (§8.1) by one policy, the expected type advising: inside the
 * result it chooses, at the top the call's value converts, and a written union is taken where no
 * lower bound joins. A call that checks without an expected type checks to the same instantiation
 * with its own result expected.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { compiledDefinition, diagnosedAt } from '../../../../compile.test-kit.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Call } from '../../../../syntax/expressions/calls/index.ts';
import { nodesUnder } from '../../../../syntax/tree/traversal.ts';
import { checkProgram } from '../../../check.ts';
import { checkedMain } from '../../../lookup/lookup.test-kit.ts';
import { typeText } from '../../text/type-text.ts';

/** The codes of the errors `main` reports. */
function reportedErrors(main: string): readonly number[] {
  const { diagnostics } = diagnosedAt(stdProgramOf({ main }), 'main');
  return diagnostics
    .filter((diagnostic) => diagnostic.severity === 'error')
    .map((diagnostic) => diagnostic.code);
}

const declarations = [
  "import Json from '/std/json'",
  'type Status = "draft" | "sent" | "failed"',
  'fn pick<T>(a: T, b: T) -> T: a',
  'fn biggest<T: Comparable>(a: T, b: T) -> T: if a > b: a else: b',
  'fn sorted<T: Comparable>(xs: Array<T>) -> Array<T>: xs',
  'fn pair<T>(a: T, b: T) -> Array<T>: [a, b]',
  'struct Box<T> { value: T }',
  'fn single<T>(value: T) -> Box<T>: Box{value}',
  'fn holdsItem<T>(self: Array<T>, item: T) -> Bool: false',
];

const parameters =
  'fn main(vs: Array<Int>, a: Int, b: Int, xs: Array<Int>, fields: Map<String, Json>)';

describe('a call checking without an expected type', () => {
  const extraDeclarations = [
    ...declarations,
    'fn wrap<T>(x: T) -> Array<T?>: [x]',
    'fn wrapContra<T>(x: T) -> (T?, fn(Array<T>) -> Int): (x, fn(xs: Array<T>): 0)',
  ];

  const calls = [
    'pick(1, 2)',
    'pick("a", "b")',
    'pick(a, none)',
    'pair(1, a)',
    'single("x")',
    'single(none)',
    'biggest(a, b)',
    'sorted(xs)',
    'vs.map(fn x: x + 1)',
    'vs.map(fn x: [x])',
    'fields.get("k")',
    'wrap(1)',
    'wrapContra(1)',
  ];

  /** The call type and instantiated type arguments of `call`, declared as `declared` if given. */
  function callFactsOf(
    call: string,
    declared?: string,
  ): { readonly callType: string | undefined; readonly typeArgs: readonly string[] | undefined } {
    const annotation = declared === undefined ? '' : `: ${declared}`;
    const text = [...extraDeclarations, `${parameters}:`, `  const it${annotation} = ${call}`].join(
      '\n',
    );
    const { checker, module, first } = checkedMain(text);
    const node = first('Call') as Call;
    const body = checker.lookup.bodyHolding(module, node);
    const type = body?.typeOf(node);
    const resolved = body?.madeCalls().find((made) => made.site === node)?.call;
    return {
      callType: type && typeText(type),
      typeArgs: resolved?.kind === 'function' ? resolved.typeArguments.map(typeText) : undefined,
    };
  }

  it('checks to the same instantiation with its own result expected', () => {
    fc.assert(
      fc.property(fc.constantFrom(...calls), (call) => {
        const inferred = callFactsOf(call);
        expect(inferred.callType).toBeDefined();
        expect(callFactsOf(call, inferred.callType)).toEqual(inferred);
      }),
      { numRuns: calls.length * 2 },
    );
  });
});

/**
 * The instantiations `main`'s functions call `name`, one of them, at, as the checker resolved each
 * call, each once: what a Definition's entry names no longer spell where instances are shared.
 */
function instantiationsOf(name: string, main: string): readonly string[] {
  const program = stdProgramOf({ main });
  const checker = checkProgram(program);
  const module = idOf('main');
  const tree = program.modules.get(module)?.tree;
  const callers = (tree === undefined ? [] : nodesUnder(tree, tree.root)).filter(
    (each): each is FunctionDeclaration => each.kind === 'FunctionDeclaration',
  );
  const spelled = callers
    .flatMap((declaration) => checker.bodyOf(declaration)?.madeCalls() ?? [])
    .flatMap(({ call }) =>
      call.kind === 'function' &&
      call.function.name.text === name &&
      checker.moduleOf(call.function) === module
        ? [`${name}<${call.typeArguments.map(typeText).join(', ')}>`]
        : [],
    );
  return [...new Set(spelled)];
}

describe('what takes a call’s value, choosing inside its result', () => {
  const consumers = [
    'fn id<T>(x: T) -> T: x',
    'fn pair<T>(a: T, b: T) -> Array<T>: [a, b]',
    'fn takeArr(xs: Array<Int?>) -> Int: 0',
    'struct Box<T> { value: T }',
    'trait Nullable:\n  fn isNone(self: Self) -> Bool',
    'fn isNone(self: Int?) -> Bool: self == none',
    'fn makeBox<T: Nullable>(x: T) -> Box<T>: Box{value: x}',
    'fn takeBox(b: Box<Int?>) -> Int: 0',
  ].join('\n');
  const mainOf = (...lines: readonly string[]) =>
    [
      consumers,
      'fn uses(c: Bool) -> Int:',
      ...lines.map((line) => `  ${line}`),
      "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): uses(true)",
    ].join('\n');

  it('is the parameter of a call it is passed to, as much as an expected type', () => {
    const main = mainOf('takeArr(pair(1, 2))');
    const { functions } = compiledDefinition(stdProgramOf({ main }), 'main');
    expect(instantiationsOf('pair', main)).toEqual(['pair<Int?>']);
    expect(functions.some((entry) => entry.name?.includes(' as ') === true)).toBe(false);
    expect(reportedErrors(mainOf('takeBox(makeBox(1))'))).toEqual([]);
  });

  it('leaves a call to convert at the top of its own result, wherever it stands', () => {
    const main = mainOf(
      'const b: Int? = if c: id(1) else: id(2)',
      'const t: (Int?, Int?) = (id(3), id(4))',
      'drop (b, t)',
      '0',
    );
    expect(instantiationsOf('id', main)).toEqual(['id<Int>']);
  });

  it('gives a call passed to a parameter the instantiation that parameter expected gives it', () => {
    const typed = [
      ['Int', '1', '2'],
      ['String', '"a"', '"b"'],
      ['Bool', 'true', 'false'],
    ] as const;
    fc.assert(
      fc.property(fc.constantFrom(...typed), ([type, a, b]) => {
        const main = [
          'fn pair<T>(a: T, b: T) -> Array<T>: [a, b]',
          `fn take(xs: Array<${type}?>) -> Int: 0`,
          `fn passed() -> Int: take(pair(${a}, ${b}))`,
          `fn expected() -> Array<${type}?>: pair(${a}, ${b})`,
          "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): drop (passed(), expected())",
        ].join('\n');
        expect(instantiationsOf('pair', main)).toHaveLength(1);
      }),
      { numRuns: 6 },
    );
  });
});
