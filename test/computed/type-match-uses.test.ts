/**
 * Uses of type `match`es as instantiations reach them (§8.1, §4.6), in the checker's types: a
 * recursive use keeps one identity when its arguments are substituted; a use with fixed arguments in
 * its own case is one finite recursive type; a literal matches a case naming its base only matched
 * whole; and a `struct{…}` literal passed as an argument agrees with the typed one for any fields.
 * How such uses check and run is a conformance test (test/conformance/04-types/06-type-aliases/).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { typeKeys } from '../../src/compiler/checker/types/identity/type-keys/index.ts';
import { substitute, substituteKept } from '../../src/compiler/checker/types/parts/substitution.ts';
import { intType } from '../../src/compiler/checker/types/type/primitives.ts';
import { unfoldRecursive } from '../../src/compiler/checker/types/type/recursive-types.ts';
import type { FunctionDeclaration } from '../../src/compiler/syntax/declarations/functions.ts';
import { mainGives } from '../main-runs.test-kit.ts';
import { longTestTimeout } from '../timeouts.ts';
import { resolveWrittenTypes, spelledTypeOf } from '../written-types.test-kit.ts';

/** `Data<D>` is recursive for a `Node`, which holds nodes, and plain for a `Leaf`. */
const dataDecls = [
  'struct Node<T> { value: T, next: Array<Node<T>> }',
  'struct Leaf<T> { value: T }',
  'type Data<D> = match D:',
  '  case Node<infer T>: { value: T, next: Array<Data<D>> }',
  '  case Leaf<infer T>: { value: T }',
];

describe('recursive type `match` uses under substitution', () => {
  it('keep one identity whichever way a recursive use is substituted', () => {
    const { checker } = resolveWrittenTypes(
      ['Int'],
      [...dataDecls, 'fn gen<T>(x: Data<Node<T>>): ()'],
    );
    const module = [...checker.program.modules.values()].find((each) =>
      each.tree.root.items.some((item) => item.kind === 'FunctionDeclaration'),
    );
    const gen = module?.tree.root.items.find(
      (item): item is FunctionDeclaration =>
        item.kind === 'FunctionDeclaration' && item.name.text === 'gen',
    );
    const [parameter] = gen === undefined ? [] : checker.parametersOf(gen);
    const [typeParameter] = gen?.typeParameters ?? [];
    expect(parameter?.type.kind).toBe('recursive');
    if (parameter?.type.kind !== 'recursive' || typeParameter?.kind !== 'TypeBinder') {
      return;
    }
    const rules = checker.typeRules;
    const substitution = new Map([[typeParameter, intType]]);
    const shape = unfoldRecursive(parameter.type);
    if (shape.kind !== 'anonymous') {
      throw new Error('A recursive type match use stands for a shape.');
    }
    expect(typeKeys.typeKey(substituteKept(shape, substitution, rules))).toBe(
      typeKeys.typeKey(substitute(parameter.type, substitution, rules)),
    );
  });
});

describe('a type `match` using itself with fixed arguments', () => {
  const selfDecls = ['type T1<T> = match T:', '  case _: { next: Array<T1<Int>> }'];

  it('is one finite recursive type, whatever its own argument', () => {
    const { types, diagnosticCodes } = resolveWrittenTypes(['T1<String>', 'T1<Int>'], selfDecls);
    expect(diagnosticCodes).toEqual([]);
    expect(types.map((type) => type.kind)).toEqual(['recursive', 'recursive']);
    expect(new Set(types.map((type) => typeKeys.typeKey(type))).size).toBe(1);
  });
});

describe('a literal matching a case naming its base type', () => {
  const decls = [
    'struct Box<T> { v: T }',
    'type M<D> = match D:',
    '  case String: "base"',
    '  case Box<String>: "boxed"',
    '  case _: "other"',
  ];
  const reduced = (written: string) => {
    const { checker, types } = resolveWrittenTypes([written], decls);
    const [type] = types;
    return type === undefined ? undefined : checker.typeKeys.typeKey(type);
  };

  it('matches it matched whole, as the subject or a member a union distributes', () => {
    expect(reduced('M<"a">')).toBe(reduced('"base"'));
    expect(reduced('M<"a" | Int>')).toBe(reduced('"base" | "other"'));
    expect(spelledTypeOf('M<"a">', decls)).toBe('M<"a">');
  });

  it('matches inside another type by its variance, a part within the one written', () => {
    expect(reduced('M<Box<"a">>')).toBe(reduced('"boxed"'));
    expect(reduced('M<Box<String>>')).toBe(reduced('"boxed"'));
  });
});

describe('a `struct{…}` literal passed as a call argument', () => {
  it('agrees with the literal given the parameter type, for any fields a call decides', {
    timeout: longTestTimeout,
  }, async () => {
    const field = fc.constantFrom(
      { type: 'Array<Int>', literal: '[]', length: 'x.f.length()' },
      { type: 'Int?', literal: 'none', length: '(x.f ?? 0)' },
      { type: 'Array<String>', literal: '["a"]', length: 'x.f.length()' },
    );
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(fc.tuple(fc.constantFrom('p', 'q', 'r'), field), {
          minLength: 1,
          maxLength: 3,
          selector: ([name]) => name,
        }),
        async (fields) => {
          const shape = `{ ${fields.map(([name, f]) => `${name}: ${f.type}`).join(', ')} }`;
          const literal = `struct{${fields.map(([name, f]) => `${name}: ${f.literal}`).join(', ')}}`;
          const total = fields.map(([name, f]) => f.length.replace('x.f', `x.${name}`)).join(' + ');
          const decls = [`fn g(x: ${shape}) -> Int: ${total}`];
          expect(await mainGives('Int', `g(${literal})`, ...decls)).toBe(
            await mainGives('Int', `const typed: ${shape} = ${literal}\ng(typed)`, ...decls),
          );
        },
      ),
      { numRuns: 20 },
    );
  });
});
