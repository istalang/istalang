/**
 * Recursive type aliases (proposal 5 §2, notes 6 and 11) in the checker's types: equi-recursive
 * identity ('typeKey' equal iff one normal form, 'Tree<T>' instantiated with 'Int' equal to
 * 'Tree<Int>', two aliases with equal bodies one type), flattening in a union ('Tree<Int> | Int' is
 * 'Tree<Int>'), 'typeText', and the compiled program's entries. Which recursive aliases are
 * accepted, and how their values run, are conformance tests
 * (test/conformance/04-types/06-type-aliases/).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { compiledDefinition } from '../../../../compile.test-kit.ts';
import { lines } from '../../../../parser/parse.test-kit.ts';
import { programModule } from '../../../../program/modules.ts';
import { type Files, idOf } from '../../../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { checkProgram } from '../../../check.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import { typeKeys } from '../../../types/identity/type-keys.ts';
import { substitute, substitutionFor } from '../../../types/parts/substitution.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { intType, stringType } from '../../../types/type/primitives.ts';

function parameterTypesOf(source: string): {
  readonly types: readonly Type[];
  readonly fn: FunctionDeclaration;
  readonly checker: ReturnType<typeof checkProgram>;
} {
  const program = stdProgramOf({ 'main.ista': source });
  const checker = checkProgram(program);
  const module = idOf('main.ista');
  const fn = programModule(program, module).tree.root.items.find(
    (item): item is FunctionDeclaration => item.kind === 'FunctionDeclaration',
  );
  if (fn === undefined) {
    throw new Error('Expected a FunctionDeclaration in main.ista');
  }
  return {
    types: checker.parametersOf(fn).map((parameter) => parameter.type),
    fn,
    checker,
  };
}

describe('identity, typeKey, normal forms, substitution and union absorption (§2, note 11)', () => {
  it('makes Tree<T> instantiated with Int equal to Tree<Int>, with the same typeKey', () => {
    const { types, fn, checker } = parameterTypesOf(
      lines(
        'type Tree<T> = T | Array<Tree<T>>',
        'fn check<T>(open: Tree<T>, concrete: Tree<Int>): ()',
      ),
    );
    const [openTree, concreteTree] = types;
    if (openTree === undefined || concreteTree === undefined) {
      throw new Error('Expected two parameter types');
    }
    const instantiated = substitute(
      openTree,
      substitutionFor(fn.typeParameters, [intType]),
      checker.typeRules,
    );
    expect(sameNormalForm(instantiated, concreteTree)).toBe(true);
    expect(typeKeys.typeKey(instantiated)).toBe(typeKeys.typeKey(concreteTree));
  });

  it('makes two recursive aliases with equal bodies one type (equi-recursive)', () => {
    const { types } = parameterTypesOf(
      lines(
        'type A = Int | Array<A>',
        'type B = Int | Array<B>',
        'fn check(a1: A, a2: A, b: B): ()',
      ),
    );
    const [a1, a2, b] = types;
    if (a1 === undefined || a2 === undefined || b === undefined) {
      throw new Error('Expected three parameter types');
    }
    expect(sameNormalForm(a1, a2)).toBe(true);
    expect(sameNormalForm(a1, b)).toBe(true);
    expect(typeKeys.typeKey(a1)).toBe(typeKeys.typeKey(b));
    expect(typeText(b)).toBe('B');
  });

  it('absorbs members that a recursive union alias already holds (Tree<Int> | Int is Tree<Int>)', () => {
    const { types } = parameterTypesOf(
      lines(
        'type Tree<T> = T | Array<Tree<T>>',
        'fn check(t: Tree<Int>, tOrInt: Tree<Int> | Int, tOrArr: Tree<Int> | Array<Tree<Int>>): ()',
      ),
    );
    const [t, tOrInt, tOrArr] = types;
    if (t === undefined || tOrInt === undefined || tOrArr === undefined) {
      throw new Error('Expected three parameter types');
    }
    expect(sameNormalForm(t, tOrInt)).toBe(true);
    expect(sameNormalForm(t, tOrArr)).toBe(true);
  });

  it('flattens a recursive union in a union: Tree<Int> | String holds its members and String', () => {
    const { types } = parameterTypesOf(
      lines(
        "import Json from '/std/json'",
        'type Tree<T> = T | Array<Tree<T>>',
        'fn check(t: Tree<Int>, u: Tree<Int> | String, j: Json | Int, o: Json?, k: Json): ()',
      ),
    );
    const [t, u, j, o, k] = types;
    expect(u?.kind === 'union' && u.members.length === 3 && t !== undefined).toBe(true);
    expect(j !== undefined && o !== undefined && k !== undefined).toBe(true);
    expect(
      [j, o].map((each) => each !== undefined && k !== undefined && sameNormalForm(each, k)),
    ).toEqual([true, true]);
    expect([j, o].map((each) => (each === undefined ? '' : typeText(each)))).toEqual([
      'Json',
      'Json',
    ]);
  });

  it('spells a recursive alias by its alias name in typeText', () => {
    const { types } = parameterTypesOf(
      lines(
        'type Tree<T> = T | Array<Tree<T>>',
        'type List = { head: Int, tail: List? }',
        'fn check(t: Tree<Int>, l: List): ()',
      ),
    );
    expect(types.map((type) => typeText(type))).toEqual(['Tree<Int>', 'List']);
  });

  it('holds typeKey(a) === typeKey(b) iff sameNormalForm(a, b) over generated types built with recursive aliases', () => {
    const { types } = parameterTypesOf(
      lines(
        'type Tree<T> = T | Array<Tree<T>>',
        'type Other<T> = T | Array<Other<T>>',
        'type List = { head: Int, tail: List? }',
        'fn check(a: Tree<Int>, b: Tree<Int>, c: Tree<String>, d: Other<Int>, e: List, f: List): ()',
      ),
    );
    const pool = [...types, intType, stringType];
    fc.assert(
      fc.property(fc.constantFrom(...pool), fc.constantFrom(...pool), (a, b) => {
        expect(typeKeys.typeKey(a) === typeKeys.typeKey(b)).toBe(sameNormalForm(a, b));
      }),
      { numRuns: 50 },
    );
  });
});

describe('a recursive type in a compiled program (docs/arch/definition.md)', () => {
  const entryNames = (main: string, others: Files = {}) =>
    compiledDefinition(stdProgramOf({ 'main.ista': main, ...others }), 'main.ista').types.map(
      (entry) => entry.name,
    );
  const program = lines(
    "import Tree from '/pkg/a.ista'\nimport * as runtime from '/std/runtime'",
    'type Forest = Tree | Array<Forest>',
    'fn size(f: Forest) -> Int:',
    '  match f:',
    '    case Int as n: return n',
    '    case _: return 2',
    'live async fn main() -> Int: await runtime.run(runtime.id()) _main()\nista async fn _main() -> Int:',
    '  const f: Forest = [1, [2]]',
    '  return size(f)',
  );

  it('names one entry for equal recursive types by their structure, whichever alias was written', () => {
    const names = entryNames(program, { 'a.ista': 'type Tree = Int | Array<Tree>' });
    expect(names.filter((name) => name === '~[|<Int,~1>;#/std/prelude.Array<~0>]')).toHaveLength(1);
    expect(names.filter((name) => name?.includes('Tree') || name?.includes('Forest'))).toEqual([]);
  });

  it('keeps every entry when an alias of the same type is added in another module', () => {
    const before = entryNames(program, { 'a.ista': 'type Tree = Int | Array<Tree>' });
    const after = entryNames(program, {
      'a.ista': 'type Tree = Int | Array<Tree>',
      'b.ista': 'type Nest = Int | Array<Nest>',
    });
    expect(after).toEqual(before);
  });
});
