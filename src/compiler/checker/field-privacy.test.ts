/**
 * Field privacy through the checker's own answers (§5.2): a shared struct's access names kept out of
 * its JSON form, the fields a key literal denotes, a caller rechecked as an associated key's domain
 * changes, and the literal-key query over rebuilt and substituted types. Where privacy refuses a
 * name is a conformance test (test/conformance/05-declarations/02-structs/).
 */

import { expect, it } from 'vitest';
import { stdProgramOf } from '../binder/bind.test-kit.ts';
import { idOf } from '../program/program.test-kit.ts';
import type { Program } from '../program/program.ts';
import { typeParametersOf } from '../syntax/declarations/binders.ts';
import { nodesUnder } from '../syntax/tree/traversal.ts';
import { checkedMain } from './lookup/lookup.test-kit.ts';
import { substitute } from './types/parts/substitution.ts';
import { mapChildren } from './types/parts/type-parts.ts';
import { literalType } from './types/type/literals.ts';
import { checkProgram } from './wiring/program/program-checking.ts';

it.each([true, false])(
  'keeps shared access names out of the cached JSON form (read first: %s)',
  (readFirst) => {
    const { module, checker } = checkedMain(`shared struct Ref { n: Int = 5 }
fn read(r: Ref) -> Int: r->n
fn copy(r: Ref) -> {n: Int}: *r
# ${readFirst}`);
    const tree = checker.program.modules.get(module)?.tree;
    if (tree === undefined) {
      throw new Error('Missing module.');
    }
    const [_, read, copy] = tree.root.items;
    if (read?.kind !== 'FunctionDeclaration' || copy?.kind !== 'FunctionDeclaration') {
      throw new Error('Missing access functions.');
    }
    const access = nodesUnder(tree, read).find((n) => n.kind === 'MemberAccess');
    const deref = nodesUnder(tree, copy).find((n) => n.kind === 'Dereference');
    const storage = access && checker.bodyOf(read)?.fieldReadOf(access)?.on;
    const value = deref && checker.bodyOf(copy)?.typeOf(deref);
    if (!(storage && value)) {
      throw new Error('Missing checked field or value.');
    }
    expect(checker.typeKeys.spelledKey(value)).toBe(checker.typeKeys.spelledKey(storage));
    for (const type of readFirst ? [storage, value] : [value, storage]) {
      const form = checker.json.formOf(type);
      expect(form.kind === 'record' && form.fields.map((f) => f.missing.kind)).toEqual([
        'required',
      ]);
    }
  },
);

it.each([
  ['keyof(A) | keyof(A)', 1],
  ['keyof(A)? | keyof(A)', 1],
  ['keyof(A) | keyof(B)', 2],
  ['String | keyof(A)', 0],
] as const)('finds the same distinct fields in a body and type argument of %s', (bound, count) => {
  const { checker, module } = checkedMain(`struct A { name: Int }
struct B { name: Int }
struct Tag<K in ${bound}>
type T = Tag<"name">
fn f() -> ${bound}: "name"`);
  const tree = checker.program.modules.get(module)?.tree;
  if (tree === undefined) {
    throw new Error('Missing module.');
  }
  const names = nodesUnder(tree, tree.root).filter((node) => node.kind === 'StringLiteral');
  const fields = names.map((name) =>
    checker.lookup
      .keyDenotationsOf(module, name)
      .map(({ declared }) => declared?.kind === 'field' && declared.field.declared?.node),
  );
  expect(fields).toHaveLength(2);
  expect(fields[0]).toHaveLength(count);
  expect(fields[1]).toEqual(fields[0]);
});

it('rechecks an unchanged caller when an associated key switches between equal domains', () => {
  let previous: Program | undefined;
  const main = `from '/pkg/lib' import Row
fn key() -> Row.Key: "_n"`;
  for (const [owner, codes] of [
    ['Box', [5031]],
    ['{ _n: Int }', []],
    ['Box', [5031]],
  ] as const) {
    const program = stdProgramOf(
      {
        main,
        lib: `struct Box { _n: Int }
struct Row:
  type Key = keyof(${owner}) | Int`,
      },
      previous,
    );
    const checker = checkProgram(program, { previous });
    const at = idOf('main');
    expect(checker.diagnosticsOf(at).map((diagnostic) => diagnostic.code)).toEqual(codes);
    previous = program;
  }
});

it('returns each declaration once from the literal-key query itself', () => {
  const { checker, module, first } = checkedMain(
    'struct Book { name: Int }\nfn f(k: keyof(Book) | keyof(Book)): ()',
  );
  const declaration = first('FunctionDeclaration');
  const parameter = declaration && checker.parametersOf(declaration)[0];
  if (parameter === undefined) {
    throw new Error('Missing parameter.');
  }
  expect(checker.literalKey(module, parameter.type, 'name').fields).toHaveLength(1);
});

it('rebuilds the key spelling alongside changed union operands', () => {
  const { checker, module, first } = checkedMain(`struct A { name: Int }
struct B { name: Bool }
fn f(x: keyof(A) | Int, y: keyof(B)): ()`);
  const declaration = first('FunctionDeclaration');
  const [source, replacement] = declaration ? checker.parametersOf(declaration) : [];
  if (!(source && replacement)) {
    throw new Error('Missing parameters.');
  }
  const rebuilt = mapChildren(
    source.type,
    (part) => (part.kind === 'literal' ? replacement.type : part),
    checker.typeRules,
  );
  expect(checker.literalKey(module, rebuilt, 'name').fields).toEqual(
    checker.literalKey(module, replacement.type, 'name').fields,
  );
});

it('keeps a member bound when its owner and its literal are substituted in separate steps', () => {
  const { checker, module, first } = checkedMain(`struct Box { name: Int }
fn f<S: {}, K in keyof(S)>(k: K?, b: Box): ()`);
  const declaration = first('FunctionDeclaration');
  if (declaration === undefined) {
    throw new Error('Missing function.');
  }
  const [record, key] = typeParametersOf(declaration.typeParameters);
  const [domain, box] = checker.parametersOf(declaration);
  if (!(record && key && domain && box)) {
    throw new Error('Missing parameters.');
  }
  const open = substitute(domain.type, new Map([[record, box.type]]), checker.typeRules);
  const closed = substitute(open, new Map([[key, literalType('name')]]), checker.typeRules);
  expect(checker.literalKey(module, closed, 'name').fields.map((field) => field.name)).toEqual([
    'name',
  ]);
});
