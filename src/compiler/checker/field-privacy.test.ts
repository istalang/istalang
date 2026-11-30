/** Field privacy follows the nominal receiver and the module writing its name. */

import { expect, it } from 'vitest';
import { stdProgramOf } from '../binder/bind.test-kit.ts';
import { idOf } from '../program/program.test-kit.ts';
import type { Program } from '../program/program.ts';
import { typeParametersOf } from '../syntax/declarations/type-parameters.ts';
import { nodesUnder } from '../syntax/tree/traversal.ts';
import { reported, reportedAt } from './check.test-kit.ts';
import { checkProgram } from './check.ts';
import { checkedMain } from './lookup/lookup.test-kit.ts';
import { substitute } from './types/parts/substitution.ts';
import { mapChildren } from './types/parts/type-parts.ts';
import { literalType } from './types/type/literals.ts';

const lib = `struct Box { _n: Int = 1 }
shared struct Ref { _n: Int = 1, pub: Int = 2 }
enum Choice { Some(_n: Int), Empty }`;

it.each([
  'fn f(b: Box) -> Int: b._n',
  'fn f(b: Box) -> Int: b["_n"]',
  'fn f() -> Box: Box{_n: 2}',
  'fn f() -> keyof(Box): "_n"',
  'fn f(r: Ref) -> Int: r->_n',
  'fn f(b: Box) -> Int: { const Box{_n as n} = b; n }',
  'fn f() -> Choice: Choice.Some(_n: 3)',
  'fn f(_n: Int) -> Box: Box{_n}',
  'fn f(b: Box): { let v = b; v._n = 2 }',
  'fn f(b: Box): { let v = b; v["_n"] = 2 }',
  'fn f(c: Choice) -> Bool: c is Choice.Some(_n: _)',
  'type N = Box["_n"]',
  'type N = Box["_n" & String]',
  'type N = Box[("_n"? & String)]',
  'fn f() -> keyof(Box)?: "_n"',
  'fn f() -> keyof(Box) | Int: "_n"',
  'fn f() -> keyof(Box) | "other": "_n"',
  'fn takes(k: keyof(Box)?) -> Int: 1\nfn f() -> Int: takes("_n")',
  'struct Tag<K in keyof(Box)>\nconst t = Tag<"_n" - "other">',
  'fn make<T>(e: {}) -> T & Box: struct{_n: 19, for k, v in ...e: [k]: v}',
  'struct Tag<K in keyof(Box)>\nconst t = Tag<"_n">',
  'struct Tag<K in keyof(Box)>\n@Tag<"_n">\nfn f() -> Int: 1',
  'enum E<K in keyof(Box)> { Empty, Some(n: Int) }\nfn f() -> Bool: E.Empty<"_n">() is E.Empty',
  'struct Tag<K in keyof(Box) = "_n"> { n: Int }',
  'fn f<T>(s: T & Box) -> Int: { const struct{_n as n} = s; n }',
  'fn f(r: Ref, flag: Bool) -> Int: (*r)[if flag: "_n" else: "pub"]',
  'type Key = keyof(Box)\nfn key() -> Key: "_n"',
  'type K<T> = match T:\n  case Int: keyof(Box)\n  case _: String\nfn key() -> K<Int>: "_n"',
  'struct Entry<K in keyof(Box)> { id: Int }\nfn f() -> Int: { const e = Entry<"_n">{id: 1}; e.id }',
  'type Key<K in keyof(Box)> = K\ntype N = Key<"_n">',
  'fn key<K in keyof(Box)>() -> K?: none\nfn f() -> Int: { _ = key<"_n">(); 0 }',
])('refuses a foreign nominal field name in %s', (use) => {
  expect(reported(`import Box, Ref, Choice from '/pkg/lib'\n${use}`, { lib }).codes).toEqual([
    5031,
  ]);
});

it('accepts structural keys, an omitted private field and a spread', () => {
  expect(
    reported(
      `import Box, Choice from '/pkg/lib'
fn shape(b: Box) -> Int: { const s: { _n: Int } = b; s._n }
fn made() -> Box: Box{}
fn positional() -> Box: Box{2}
fn unnamedVariant() -> Choice: Choice.Some(2)
fn readKey(b: Box, k: keyof(Box)) -> Int: b[k]
fn mapped(b: { [K in keyof(Box)]: Box[K] }) -> Int: b._n
fn copied(b: Box) -> Box: Box{...b}`,
      { lib },
    ).codes,
  ).toEqual([]);
});

it('grants a test module access only through a direct import of the owner', () => {
  const bridge =
    "export Box as Exposed from '/pkg/lib'\nimport Box from '/pkg/lib'\nfn make() -> Box: Box{}";
  const test = "import Exposed, make from '/pkg/bridge'\nfn read(b: Exposed = make()) -> Int: b._n";
  const run = (direct: string) =>
    reportedAt('a.test.ista', { 'a.test.ista': test + direct, bridge, lib }).codes;
  expect(run('')).toEqual([5031]);
  expect(run("\nexport Box from '/pkg/lib'")).toEqual([5031]);
  expect(run("\nimport Box from '/pkg/lib'")).toEqual([]);
});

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

it('distinguishes a literal naming a loop key from ordinary String comparison', () => {
  const body = (compare: string) => `import Box from '/pkg/lib'
fn sees(b:Box) -> Bool:
  let seen = false
  for k, v in ...b:
    const text:String = k
    seen = ${compare}
  seen`;
  // The field pass also knows that this equality is true.
  expect(reported(body('k == "_n"'), { lib }).codes).toEqual([5421, 5031]);
  expect(reported(body('text == "_n"'), { lib }).codes).toEqual([]);
});

it.each(['keyof(A) | keyof(B)', 'keyof(B) | keyof(A)'])(
  'accepts any accessible interpretation in %s',
  (union) => {
    const other = 'struct B { _n: Int = 1 }';
    const own = `import B from '/pkg/b'
struct A { _n: Int = 2 }
fn key() -> ${union}: "_n"
fn via() -> ${union}: {const k:keyof(A)="_n"; k}`;
    expect(reportedAt('a', { a: own, b: other }).codes).toEqual([]);
    expect(
      reported(`import A from '/pkg/a'\nimport B from '/pkg/b'\nfn key() -> ${union}: "_n"`, {
        a: own,
        b: other,
      }).codes,
    ).toEqual([5031]);
    expect(
      reportedAt('a', { a: `${own}\nfn direct(b:B) -> Int: b["_n"]`, b: other }).codes,
    ).toEqual([5031]);
  },
);
it.each([
  'keyof(Box) | String',
  'keyof(Box) | "_n"',
  '"_n" | keyof(Box)',
  'keyof(Box) | keyof({ _n: Int })',
])('can supply text or a structural key in %s', (target) => {
  expect(reported(`import Box from '/pkg/lib'\nfn f() -> ${target}: "_n"`, { lib }).codes).toEqual(
    [],
  );
});

it.each([
  'Row.Key',
  'Row.Key?',
  'Int | Row.Key',
  'Row.Key | Int',
  'Row.Key & String',
  'String & keyof(Box)',
  'keyof(Box) - "tag"',
  'MaybeKey<keyof(Box)>',
  'RowOf<Box>.Key',
  'KeysWithNamedConstraint<Box>',
  'Nested',
  'Selected<Int>',
  'SelectedRow<Int>.Key',
])('keeps the written key domain of %s through expansion and reduction', (target) => {
  const declarations = `struct Box { _n: Int, tag: Int }
struct Row:
  type Key = keyof(Box)
struct RowOf<S is struct>:
  type Key = keyof(S)
type Nested = keyof(Box) | Array<Nested>
type Selected<T> = match T:
  case Int: keyof(Box)
  case _: String
struct SelectedRow<T>:
  type Key = match T:
    case Int: keyof(Box)
    case _: String
type KeysWithNamedConstraint<S is struct { _n: Int }> = keyof(S)
type MaybeKey<T> = T | Int`;
  expect(
    reported(
      `import Box, Row, RowOf, MaybeKey, KeysWithNamedConstraint, Nested, Selected, SelectedRow from '/pkg/lib'
fn f() -> ${target}: "_n"`,
      { lib: declarations },
    ).codes,
  ).toEqual([5031]);
});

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
  const main = `import Row from '/pkg/lib'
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

it('filters an accessible arm by its narrowed domain before deciding access', () => {
  const source = `import Box from '/pkg/lib'
struct Own { _n: Int, other: Int }
fn key() -> (keyof(Own) - "_n") | keyof(Box): "_n"`;
  expect(reported(source, { lib }).codes).toEqual([5031]);
});

it('reads the written member bound of a type argument only when it has one', () => {
  expect(
    reported(
      `import Box from '/pkg/lib'
type Identity<T> = T
type Name = Identity<keyof(Box) & "_n">`,
      { lib },
    ).codes,
  ).toEqual([]);
});

it.each(['("_n")', 'if flag: "_n" else: "tag"'])(
  'preserves the expected recursive alias through %s',
  (body) => {
    const foreign = 'struct Box { _n: Int, tag: Int }\ntype Nested = keyof(Box) | Array<Nested>';
    expect(
      reported(`import Nested from '/pkg/lib'\nfn f(flag: Bool) -> Nested: ${body}`, {
        lib: foreign,
      }).codes,
    ).toEqual([5031]);
  },
);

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

it.each([
  ['K?', '"_n"'],
  ['K | Int', '"_n"'],
  ['Int | K', '"_n"'],
  ['Maybe<K>', '"_n"'],
  ['Array<K?>', '["_n"]'],
])('checks literals against the inferred member bound in %s', (parameter, argument) => {
  const foreign = 'struct Box { _n: Int = 1, tag: Int = 2 }';
  const source = `import Box from '/pkg/lib'
type Maybe<T> = T | Int
fn pick<S is struct, K in keyof(S)>(b: S, k: ${parameter}) -> Int: 0
fn f() -> Int: pick(Box{}, ${argument})`;
  expect(reported(source, { lib: foreign }).codes).toEqual([5031]);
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
fn f<S is struct, K in keyof(S)>(k: K?, b: Box): ()`);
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
