/**
 * Durable keys of declarations, nested functions, annotations and field loops: what tells each
 * from its siblings, and how an entry's tie is keyed where a caller's has no key.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { programModule } from '../../../program/modules.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { declaredFunctions } from '../../../syntax/declarations/functions.ts';
import type { Lambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { Annotation } from '../../../syntax/items.ts';
import type { SyntaxNode } from '../../../syntax/tree/index.ts';
import { nodesUnder } from '../../../syntax/tree/traversal.ts';
import type { Checker } from '../../check.ts';
import { checkProgram } from '../../wiring/program/program-checking.ts';
import { DurableKeys } from './index.ts';

const ordinal = /\/\d+$/u;
const firstTied = /\/0$/u;
const secondTied = /\/1$/u;
const keepsItself = /\/fn\(n: Int\) -> Int: n$/u;
const negates = /\/fn\(n: Int\) -> Int: -n$/u;
const outsideItsSet = /outside its own overload set/u;

/** A program whose `main` is `text`, checked, and `main`'s nodes of `kind` in source order. */
function checkedMain<Kind extends SyntaxNode['kind']>(text: string, kind: Kind) {
  const program = stdProgramOf({ main: text });
  const checker = checkProgram(program);
  const module = idOf('main');
  const { tree } = programModule(program, module);
  const nodes = nodesUnder(tree, tree.root)
    .filter((node): node is Extract<SyntaxNode, { kind: Kind }> => node.kind === kind)
    .toSorted((first, second) => first.span.from - second.span.from);
  return { checker, module, tree, nodes };
}

describe('a declaration', () => {
  const statics = `
struct Box { n: Int }
fn Box.build(n: Int) -> String: "one"
fn Box.build(s: String) -> String: "text"
fn Box.make() -> Box: Box{n: 0}
`;

  it('is told from its overloads by what it takes, never by its place among them', () => {
    const { checker, tree } = checkedMain(statics, 'FunctionDeclaration');
    const [int, text, make] = declaredFunctions(tree.root).map((each) =>
      checker.keys.declaration(each),
    );
    expect([int, text, make]).toEqual([
      '["/pkg/main","Box.build"](Int)',
      '["/pkg/main","Box.build"](String)',
      '["/pkg/main","Box.make"]()',
    ]);
  });

  it('keeps its module and its name apart', () => {
    const program = stdProgramOf({
      main: "from '/pkg/main.Approval' import * as other\nstruct Approval { n: Int }\nfn Approval.render() -> Int: 1",
      'main.Approval': 'fn render() -> Int: 2',
    });
    const checker = checkProgram(program);
    const [[own] = [], [elsewhere] = []] = ['main', 'main.Approval'].map((key) =>
      declaredFunctions(programModule(program, idOf(key)).tree.root),
    );
    expect(own && checker.keys.declaration(own)).not.toBe(
      elsewhere && checker.keys.declaration(elsewhere),
    );
  });

  it('takes its ordinal among the overloads tied on what they take, which a caller has no key for', () => {
    const { checker, tree } = checkedMain(
      'fn tied<A>() -> Int: 1\nfn tied<A, B>() -> Int: 2\nfn alone(n: Int) -> Int: n\n',
      'FunctionDeclaration',
    );
    const [first, second, alone] = declaredFunctions(tree.root).map((each) =>
      checker.keys.declaration(each),
    );
    expect([first, second, alone]).toEqual([
      '["/pkg/main","tied"]()/0',
      '["/pkg/main","tied"]()/1',
      '["/pkg/main","alone"](Int)',
    ]);
  });

  it('is refused outside its own overload set', () => {
    const { checker, tree } = checkedMain(statics, 'FunctionDeclaration');
    const [declaration] = declaredFunctions(tree.root);
    const keys = new DurableKeys(withOverloads(checker, () => []));
    expect(declaration && (() => keys.declaration(declaration))).toThrow(outsideItsSet);
  });
});

describe('a nested function', () => {
  const twins = `
fn twice() -> Array<Int>:
  const first = fn(n: Int) -> Int: n
  const byType = fn() -> Int: 0
  const second = fn(n: Int) -> Int: n
  [first(1), byType(), second(2)]
`;

  it('is keyed by its type where no sibling shares it, and by its code where one does', () => {
    const { checker, module, nodes } = checkedMain(
      twins.replace('const second = fn(n: Int) -> Int: n', 'const second = fn(n: Int) -> Int: -n'),
      'Lambda',
    );
    const [first, byType, second] = nodes.map((each) => checker.keys.nested(module, each));
    expect(byType).toBe('["/pkg/main","twice"]()/fn<Never,Never>()->Int');
    expect(first).toMatch(keepsItself);
    expect(second).toMatch(negates);
  });

  it('takes its ordinal among the siblings alike, where a caller has no key', () => {
    const { checker, module, nodes } = checkedMain(twins, 'Lambda');
    const keys = nodes.map((each: Lambda) => checker.keys.nested(module, each));
    const [one, , other] = keys;
    expect([one, other]).toEqual([
      expect.stringMatching(firstTied),
      expect.stringMatching(secondTied),
    ]);
    expect(new Set(keys).size).toBe(3);
  });
});

describe('an annotation', () => {
  it('is keyed by what it annotates and its code', () => {
    const { checker, module, nodes } = checkedMain(
      'struct Note { text: String }\n@Note{"a"}\nfn one() -> Int: 1\n@Note{"a"}\nfn two() -> Int: 2\n',
      'Annotation',
    );
    const [one, two] = nodes.map((each: Annotation) => checker.keys.annotation(module, each));
    expect(one).toBe('["/pkg/main","one"]()@Note{"a"}');
    expect(two).toBe('["/pkg/main","two"]()@Note{"a"}');
    expect(one).not.toMatch(ordinal);
  });
});

describe('a field loop', () => {
  it('is keyed by its ordinal among its declaration’s, in source order', () => {
    const { checker, module, tree, nodes } = checkedMain(
      `struct P { a: Int, b: Int }
fn first(p: P) -> Array<Int>: [for k, v in ...p: v]
fn sums(p: P) -> Array<Int>:
  const keys = [for k, v in ...p: v]
  const doubled = [for k, v in ...p: v * 2]
  [...keys, ...doubled]
`,
      'FieldComprehension',
    );
    const [first, sums] = declaredFunctions(tree.root);
    const [own, ...others] = nodes;
    const ordinals = (owner: SyntaxNode | undefined, loops: typeof nodes) =>
      loops.map((each) => owner && checker.keys.fieldLoop(module, owner, each.header));
    expect([...ordinals(first, own ? [own] : []), ...ordinals(sums, others)]).toEqual([0, 0, 1]);
  });
});

/** `checker` answering `overloadsOf` with `overloadsOf`, as a broken checker might. */
function withOverloads(checker: Checker, overloadsOf: Checker['overloadsOf']) {
  return new Proxy(checker, {
    get: (target, property) => {
      if (property === 'overloadsOf') {
        return overloadsOf;
      }
      const value: unknown = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as unknown as ConstructorParameters<typeof DurableKeys>[0];
}
