/**
 * The finite universe the algebra's laws range over (proposal 21 design 11), covering every
 * component of a descriptor: bits, integers and strings finite and cofinite, one-element and
 * longer tuples, a covariant and an invariant nominal type, an enum with an empty variant, an
 * empty struct, an extern type, functions differing in passing, marks, sendability and packs,
 * `any` types with trait sets, type parameters, a recursive type, and meets and differences.
 */

import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type {
  FunctionDeclaration,
  TypeAliasDeclaration,
} from '../../../syntax/declarations/index.ts';
import { type Checker, checkProgram } from '../../check.ts';
import type { Type } from '../type/index.ts';
import { intType, noneType, stringType } from '../type/primitives.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { differenceOf, meetOf, unionOf } from './index.ts';

const declarations = `
struct Box<T> { v: T }
struct Cell<T> { put: fn(T) -> T }
struct Void { never: Never }
enum Res<T, E> { Ok(value: T), Err(error: E) }
trait Show:
  fn show(self: Self) -> String
fn show(self: Int) -> String: "int"
type L = None | (Int, L)
type M = None | (Int?, M)
fn generic<T, U is Show, ...A>(t: T, u: U, h: fn(Int, ...A) -> Int, k: fn(Int, ...A) -> Int?): ()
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
  'Cell<Int>',
  'Cell<Int?>',
  'Res<Int, Never>',
  'Res<Int, String>',
  'Res<Never, Never>',
  'Void',
  'Array<Never>',
  'Array<Int>',
  'fn(Int) -> Int',
  'fn(Int?) -> Int',
  'fn(String) -> Int',
  'fn(&Int) -> Int',
  'fn(Int) -> Int?',
  'fn(Int) -> Never',
  'live fn(Int) -> Int',
  'sendable fn(Int) -> Int',
  'fn(Int | String) -> Int',
  'any Show',
  'any Stringable',
  'any Show & Stringable',
  'L',
  'M',
] as const;

/** The universe: its checker, its rules, and its types by name. */
export interface Universe {
  readonly checker: Checker;
  readonly rules: TypeRules;
  readonly types: readonly Type[];
  readonly named: (spelling: string) => Type;
}

/** A universe checked afresh, so its tables start cold. */
export function universe(): Universe {
  const aliases = spellings.map((type, index) => `type U${index} = ${type}`).join('\n');
  const program = stdProgramOf({ 'main.ista': `${declarations}\n${aliases}\n` });
  const checker = checkProgram(program);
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
  const { typeRules: rules } = checker;
  const byName = new Map<string, Type>(
    spellings.map((spelling, index) => [spelling, alias(`U${index}`)]),
  );
  const written = (spelling: (typeof spellings)[number]) => byName.get(spelling) as Type;
  const opened: readonly (readonly [string, Type])[] = [
    ['T', t as Type],
    ['U', u as Type],
    ['fn(Int, ...A) -> Int', h as Type],
    ['fn(Int, ...A) -> Int?', k as Type],
    ['T | Int', unionOf([t as Type, intType], rules)],
    ['(T, Int)', { kind: 'tuple', elements: [t as Type, intType] }],
    ['T & Int', meetOf(t as Type, intType, rules)],
    ['T - None', differenceOf(t as Type, noneType, rules)],
    ['Int - 0', differenceOf(intType, written('0'), rules)],
    ['String - ""', differenceOf(stringType, written('""'), rules)],
    ['any Show - Int', differenceOf(written('any Show'), intType, rules)],
  ];
  for (const [name, type] of opened) {
    byName.set(name, type);
  }
  return {
    checker,
    rules,
    types: [...byName.values()],
    named: (spelling) => byName.get(spelling) ?? unreachableSpelling(spelling),
  };
}

function unreachableSpelling(spelling: string): never {
  throw new Error(`The universe has no ${spelling}.`);
}

/** Whether a test can tell `type`'s values apart, so it may stand right of a `-` (Rule 6). */
export function isTestable(type: Type): boolean {
  switch (type.kind) {
    case 'union':
      return type.members.every(isTestable);
    case 'tuple':
      return type.elements.every(isTestable);
    case 'primitive':
    case 'literal':
    case 'nominal':
    case 'any':
      return true;
    default:
      return false;
  }
}
