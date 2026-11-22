/**
 * The finite universe the algebra's laws range over (proposal 21 design 11), covering every
 * component of a descriptor: bits, integers and strings finite and cofinite, one-element and
 * longer tuples, a covariant, a contravariant and an invariant nominal type, a struct beside the
 * shape it converts into, two spellings of one set no merge joins, an enum with an empty variant,
 * an empty struct, extern types, functions differing in passing, arity, marks, sendability and
 * packs, `any` types with trait sets and a trait ordering its instances by variance, type
 * parameters (a member one and a struct-constrained one among them), a recursive type, and meets
 * and differences, over tuples and structs too.
 */

import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type {
  FunctionDeclaration,
  TypeAliasDeclaration,
} from '../../../syntax/declarations/index.ts';
import { checkedApart } from '../../check.test-kit.ts';
import type { Checker } from '../../check.ts';
import type { Fitting } from '../fitting/fit/index.ts';
import { membersOf, type Type } from '../type/index.ts';
import { intType, noneType, stringType, tupleElements } from '../type/primitives.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { differenceOf, meetOf, unionOf } from './index.ts';

const declarations = `
struct Box<T> { v: T }
struct Cell<T> { put: fn(T) -> T }
struct Sink<T> { put: fn(T) -> Unit }
struct Pixel { x: Int, y: Int }
struct IntSource { n: Int }
fn conv(self: IntSource) -> Int: self.n
struct Void { never: Never }
struct Opt<T> { v: T? }
struct Tag<T> { n: Int }
enum Res<T, E> { Ok(value: T), Err(error: E) }
trait Show:
  fn show(self: Self) -> String
fn show(self: Int) -> String: "int"
trait Conv<T>:
  fn conv(self: Self) -> T
type L = None | (Int, L)
type M = None | (Int?, M)
fn generic<T, U is Show, ...A>(t: T, u: U, h: fn(Int, ...A) -> Int, k: fn(Int, ...A) -> Int?): ()
fn shaped<S is struct { x: Int }>(s: S): ()
fn member<K in Mark>(k: K): ()
`;

/** The written types of the universe, each a top-level alias. */
const spellings = [
  'Never',
  'None',
  'Unit',
  'Bool',
  'true',
  'false',
  'Float',
  'Int',
  '0',
  '1',
  '0 | 1',
  'Int?',
  'String',
  '""',
  '"a"',
  '"a" | "b"',
  'Int | String',
  '(Int,)',
  '(0,)',
  '(None,)',
  '(Int, String)',
  '(Int?, Bool)',
  '(None, Bool)',
  '(Int, true) | (0, false)',
  'Box<Int>',
  'Box<Int?>',
  'Box<0>',
  'Box<Never>',
  'Box<(Int, String) | (Int, Bool)>',
  'Box<(Int, String | Bool)>',
  'Cell<Int>',
  'Cell<Int?>',
  'Sink<Int>',
  'Sink<Int?>',
  'Sink<String>',
  'Pixel',
  '{ x: Int, y: Int }',
  '{ x: Int }',
  'IntSource',
  'Res<Int, Never>',
  'Res<Int, String>',
  'Res<Never, Never>',
  'Void',
  'Opt<Never>',
  'Tag<Never>',
  'Slot<Never>',
  'Array<Never>',
  'Array<Int>',
  'Array<Int?>',
  'Map<String, Never>',
  'fn(Int) -> Int',
  'fn(Int, Int) -> Int',
  'fn(Int?) -> Int',
  'fn(String) -> Int',
  'fn(&Int) -> Int',
  'fn(Int) -> Int?',
  'fn(Int) -> Never',
  'live fn(Int) -> Int',
  'ista fn(Int) -> Int',
  'inert fn(Int) -> Int',
  'ista fn() -> Int',
  'ista async fn() -> Int',
  'sendable fn(Int) -> Int',
  'fn(Int | String) -> Int',
  'any(Show)',
  'any(Stringable)',
  'any(Show & Stringable)',
  'any(Conv<Int>)',
  'any(Conv<Int?>)',
  'any(Conv<String>)',
  'L',
  'M',
] as const;

/** The universe: its checker, its rules and fitting, and its types by name. */
export interface Universe {
  readonly checker: Checker;
  readonly rules: TypeRules;
  readonly fitting: Fitting;
  readonly types: readonly Type[];
  readonly named: (spelling: string) => Type;
}

/** A universe checked afresh, so its tables start cold. */
export function universe(): Universe {
  const aliases = spellings.map((type, index) => `type U${index} = ${type}`).join('\n');
  const program = stdProgramOf({ 'main.ista': `${declarations}\n${aliases}\n` });
  // The program checker itself, not `checkProgram`'s `Checker`, which keeps its fitting inside.
  const checker = checkedApart(program);
  const errors = checker.diagnosticsOf(idOf('main.ista'));
  if (errors.length > 0) {
    throw new Error(`The universe doesn't check: ${JSON.stringify(errors)}`);
  }
  const items = program.modules.get(idOf('main.ista'))?.tree.root.items ?? [];
  const alias = (name: string) =>
    checker.aliasedType(
      items.find(
        (item): item is TypeAliasDeclaration =>
          item.kind === 'TypeAliasDeclaration' && item.name.text === name,
      ) as TypeAliasDeclaration,
    );
  const generic = items.find(
    (item): item is FunctionDeclaration =>
      item.kind === 'FunctionDeclaration' && item.name.text === 'generic',
  ) as FunctionDeclaration;
  const [t, u, h, k] = checker.parametersOf(generic).map((parameter) => parameter.type) as Type[];
  const member = items.find(
    (item): item is FunctionDeclaration =>
      item.kind === 'FunctionDeclaration' && item.name.text === 'member',
  ) as FunctionDeclaration;
  const [mark] = checker.parametersOf(member).map((parameter) => parameter.type) as Type[];
  const shaped = items.find(
    (item): item is FunctionDeclaration =>
      item.kind === 'FunctionDeclaration' && item.name.text === 'shaped',
  ) as FunctionDeclaration;
  const [s] = checker.parametersOf(shaped).map((parameter) => parameter.type) as Type[];
  const { typeRules: rules, fitting } = checker;
  const byName = new Map<string, Type>(
    spellings.map((spelling, index) => [spelling, alias(`U${index}`)]),
  );
  const written = (spelling: (typeof spellings)[number]) => byName.get(spelling) as Type;
  const opened: readonly (readonly [string, Type])[] = [
    ['T', t as Type],
    ['U', u as Type],
    ['K', mark as Type],
    ['fn(Int, ...A) -> Int', h as Type],
    ['fn(Int, ...A) -> Int?', k as Type],
    ['T | Int', unionOf([t as Type, intType], rules)],
    ['(T, Int)', { kind: 'tuple', elements: [t as Type, intType] }],
    ['T & Int', meetOf(t as Type, intType, rules)],
    ['T - None', differenceOf(t as Type, noneType, rules)],
    ['U & Int', meetOf(u as Type, intType, rules)],
    ['(U & Int) - 0', differenceOf(meetOf(u as Type, intType, rules), written('0'), rules)],
    ['S', s as Type],
    ['S - None', differenceOf(s as Type, noneType, rules)],
    ['{ x: Int } & S', meetOf(written('{ x: Int }'), s as Type, rules)],
    ['(Int?, Bool) & T', meetOf(written('(Int?, Bool)'), t as Type, rules)],
    ['Int - 0', differenceOf(intType, written('0'), rules)],
    ['String - ""', differenceOf(stringType, written('""'), rules)],
    ['any(Show) - Int', differenceOf(written('any(Show)'), intType, rules)],
  ];
  for (const [name, type] of opened) {
    byName.set(name, type);
  }
  return {
    checker,
    rules,
    fitting,
    types: [...byName.values()],
    named: (spelling) => byName.get(spelling) ?? unreachableSpelling(spelling),
  };
}

function unreachableSpelling(spelling: string): never {
  throw new Error(`The universe has no ${spelling}.`);
}

/**
 * Whether a type a test tells apart holds a type parameter, as a member or a tuple's item: a test
 * each instantiation decides, which takes nothing of a part until then (constructors-of.ts).
 */
export function holdsParameter(type: Type): boolean {
  return membersOf(type).some(
    (member) => member.kind === 'parameter' || (tupleElements(member) ?? []).some(holdsParameter),
  );
}
