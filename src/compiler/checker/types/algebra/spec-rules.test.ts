/**
 * Proposal 21's rules as the algebra answers them, the cases algebra.test.ts leaves out, each read
 * from the proposal rather than from the code: Rule 1's table (an argument of each variance, `any`
 * through a trait's variance, conversions kept out of inclusion, function meets by arity, mark and
 * sendability, a member parameter), Rule 2's budget, Rule 4's merges, Rule 6's `any` meets, Rule
 * 8's arguments never emptying a type, Rule 9's exact type match, Rule 10's literal identity, and
 * design 8's strip after substitution at both entrances lowering reads types through.
 *
 * - A child process bounds the time even if a solver stops returning. Admitted inputs also have
 *   distinct descriptor and search budgets, and a question's verdict is stable across input orders.
 */

import { spawnSync } from 'node:child_process';
import process from 'node:process';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { declaredTypesOf } from '../../../lowering/declared-types.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type { TypeAliasDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import { instantiationBy } from '../../wiring/body/facts/instantiation.ts';
import { checkProgram } from '../../wiring/program/program-checking.ts';
import { typeKeys } from '../identity/type-keys/index.ts';
import type { Substitution } from '../parts/substitution.ts';
import { typeText } from '../text/type-text.ts';
import { budgetAnswer, noAnswer, yesAnswer } from '../type/answers.ts';
import { membersOf, nominalType, type Type } from '../type/index.ts';
import { literalType } from '../type/literals.ts';
import { boolType, intType, neverType, noneType, stringType } from '../type/primitives.ts';
import { tupleType } from '../type/tuples.ts';
import { noProgramRules } from '../type/type-rules.test-kit.ts';
import { differenceOf, meetOf, unionOf } from './index.ts';
import { areDisjoint, emptyTogether, isBelow, isEmpty } from './questions.ts';
import { universe } from './universe.test-kit.ts';

const { checker, rules, named } = universe();
const below = (lower: string, upper: string) => isBelow(named(lower), named(upper), rules).kind;
const empty = (type: string) => isEmpty(named(type), rules).kind;
const met = (first: string, second: string) => typeText(meetOf(named(first), named(second), rules));
const keyOf = (type: Type) => typeKeys.typeKey(type);

describe("Rule 1: each form's values", () => {
  it('orders a contravariant argument reversed, two instances meeting at its union', () => {
    expect(below('Sink<Int?>', 'Sink<Int>')).toBe('yes');
    expect(below('Sink<Int>', 'Sink<Int?>')).toBe('no');
    expect(met('Sink<Int>', 'Sink<String>')).toBe('Sink<Int | String>');
  });

  it('orders arrays by their items', () => {
    expect(below('Array<Int>', 'Array<Int?>')).toBe('yes');
    expect(below('Array<Int?>', 'Array<Int>')).toBe('no');
  });

  it("puts a type meeting a trait inside its any types, through the trait's variance", () => {
    expect(below('IntSource', 'any(Conv<Int>)')).toBe('yes');
    expect(below('IntSource', 'any(Conv<Int?>)')).toBe('yes');
    expect(below('IntSource', 'any(Conv<String>)')).toBe('no');
    expect(below('any(Conv<Int>)', 'any(Conv<Int?>)')).toBe('yes');
  });

  it('keeps the three conversions out of inclusion: an anonymous struct, a function made async, (T,)', () => {
    expect(below('Pixel', '{ x: Int, y: Int }')).toBe('no');
    expect(below('{ x: Int, y: Int }', 'Pixel')).toBe('no');
    expect(below('ista fn() -> Int', 'ista async fn() -> Int')).toBe('no');
    expect(below('Int', '(Int,)')).toBe('no');
    expect(below('(Int,)', 'Int')).toBe('no');
  });

  it('meets function types of two arities, or a pack against fixed parameters, in Never', () => {
    expect(met('fn(Int) -> Int', 'fn(Int, Int) -> Int')).toBe('Never');
    expect(met('fn(Int, ...A) -> Int', 'fn(Int) -> Int')).toBe('Never');
  });

  it('meets marks and sendabilities at the lower of the two', () => {
    expect(met('live fn(Int) -> Int', 'ista fn(Int) -> Int')).toBe('fn(Int) -> Int');
    expect(met('inert fn(Int) -> Int', 'sendable fn(Int) -> Int')).toBe('sendable fn(Int) -> Int');
    expect(met('live fn(Int) -> Int', 'sendable fn(Int) -> Int')).toBe('sendable fn(Int) -> Int');
  });

  it("puts a member parameter below its members' union, and never empty (§4.6)", () => {
    expect(below('K', 'String')).toBe('yes');
    expect(below('K', 'Never')).toBe('no');
    expect(empty('K')).toBe('no');
  });

  it('reads T & any(C), for a T: C, as a meet, since T may hold a member meeting no C', () => {
    expect(met('U', 'any(Show)')).toBe('U & any(Show)');
  });

  it('reads a T: C as sharing values with a type not meeting C, which a union holding it may meet', () => {
    // A union meets a trait through a function of its own (§8.2): `Optional.default` makes `T?`
    // `Default`, so `none` is a value of a `T: Default` that is a `String?`; for the same reason a
    // `T: C` is inside no `any(C)`, which holds a value only as a member meeting C (§8.3).
    expect(areDisjoint(named('U'), noneType, rules).kind).toBe('no');
    expect(areDisjoint(named('U'), stringType, rules).kind).toBe('no');
    expect(typeText(differenceOf(named('U'), noneType, rules))).toBe('U - None');
    expect(below('U', 'any(Show)')).toBe('no');
  });
});

function booleanPoints(width: number): readonly Type[] {
  return Array.from({ length: 2 ** width }, (_, bits) =>
    tupleType(
      Array.from({ length: width }, (__, at) => literalType(Math.floor(bits / 2 ** at) % 2 === 1)),
    ),
  );
}

describe('Rule 2: a question past its budget', () => {
  it('admits 4,096 clauses and lets an empty positive decide beside an oversized descriptor', () => {
    const atoms = Array.from({ length: 4097 }, (_, i) => literalType(BigInt(i)));
    const admitted = unionOf(atoms.slice(1), noProgramRules);
    const oversized = unionOf(atoms, noProgramRules);
    expect(emptyTogether([admitted], [], noProgramRules)).toBe(noAnswer);
    expect(emptyTogether([oversized], [], noProgramRules)).toBe(budgetAnswer);
    expect(emptyTogether([oversized, neverType], [], noProgramRules)).toBe(yesAnswer);
  });

  it.each([
    [10, yesAnswer],
    [11, budgetAnswer],
  ] as const)('checks all points of a %i-Boolean product', (width, expected) => {
    const product = tupleType(Array.from({ length: width }, () => boolType));
    expect(isBelow(product, unionOf(booleanPoints(width), noProgramRules), noProgramRules)).toBe(
      expected,
    );
  });

  it('ends, answering or saying budget: four Bools below their sixteen one-value tuples', () => {
    const from = (module: string) => JSON.stringify(new URL(module, import.meta.url).href);
    const program = `
      const { boolType } = await import(${from('../type/primitives.ts')});
      const { literalType } = await import(${from('../type/literals.ts')});
      const { tupleType } = await import(${from('../type/tuples.ts')});
      const { noProgramRules } = await import(${from('../type/type-rules.test-kit.ts')});
      const { unionOf } = await import(${from('./index.ts')});
      const { isBelow } = await import(${from('./questions.ts')});
      const width = 4;
      const each = Array.from({ length: 2 ** width }, (_, bits) =>
        tupleType(Array.from({ length: width }, (_, at) => literalType(Math.floor(bits / 2 ** at) % 2 === 1))));
      const all = tupleType(Array.from({ length: width }, () => boolType));
      const answer = isBelow(all, unionOf(each, noProgramRules), noProgramRules);
      console.log(answer.kind === 'notYet' ? 'notYet:' + answer.cause : answer.kind);
    `;
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', program], {
      encoding: 'utf8',
      timeout: 20_000,
    });
    expect(run.signal, 'the question ran past 20 s without answering').toBeNull();
    expect(run.stderr).toBe('');
    expect(['yes', 'notYet:budget']).toContain(run.stdout.trim());
  });

  it('gives one verdict whatever order the types of one question come in', () => {
    // Asked with rules no checker registered, so each order is computed afresh, as the first
    // checking order to reach a question would compute it.
    const width = 6;
    const bools = tupleType(Array.from({ length: width }, () => named('Bool')));
    const each = booleanPoints(width);
    const large = differenceOf(bools, unionOf(each, noProgramRules), noProgramRules);
    const first = unionOf([intType, bools], noProgramRules);
    const second = unionOf([large, intType], noProgramRules);
    const respelled = unionOf([intType, large], noProgramRules);
    const verdict = areDisjoint(first, second, noProgramRules);
    expect(areDisjoint(second, first, noProgramRules)).toBe(verdict);
    expect(areDisjoint(first, respelled, noProgramRules)).toBe(verdict);
    expect(areDisjoint(respelled, first, noProgramRules)).toBe(verdict);
  });

  it('decides a question well inside the measure: Int below twenty differences of it', () => {
    // A small input and a short proof: every Int is in all of these differences but one.
    const each = Array.from({ length: 20 }, (_, value) =>
      differenceOf(intType, literalType(BigInt(value)), noProgramRules),
    );
    expect(isBelow(intType, unionOf(each, noProgramRules), noProgramRules).kind).toBe('yes');
  });

  it('gives one verdict whatever order a union was written in', () => {
    // One type, one key: five Bools against every one-value tuple of them but one.
    const width = 5;
    const bools = tupleType(Array.from({ length: width }, () => named('Bool')));
    const others = booleanPoints(width).filter((_, bits) => bits !== 2 ** (width - 1));
    const written = unionOf(others, noProgramRules);
    const reversed = unionOf([...others].reverse(), noProgramRules);
    expect(keyOf(reversed)).toBe(keyOf(written));
    expect(isBelow(bools, reversed, noProgramRules)).toBe(isBelow(bools, written, noProgramRules));
  });

  it.each([5, 7])('gives one verdict whatever declaration was keyed first, %i wide', (width) => {
    // The same program checked twice, its structs first keyed in either order, as two checking
    // orders (or two files opened first) would key them: one question, one verdict. At 7 wide
    // the question is far inside the measured budget (emptiness/measures.ts), yet long to search.
    const verdictKeyingFirst = (first: 'A' | 'B') => {
      // Numbers of one width, so keying first means ordering first.
      while (
        String(typeKeys.identityOf({})).length !== String(typeKeys.identityOf({}) + 9).length
      ) {
        // Burn numbers up to the next run of one width.
      }
      const checked = stdProgramOf({
        'main.ista': 'struct A { n: Int }\nstruct B { n: Int }\ntype TA = A\ntype TB = B\n',
      });
      const program = checkProgram(checked);
      const alias = (name: string) =>
        program.aliasedType(
          checked.modules
            .get(idOf('main.ista'))
            ?.tree.root.items.find(
              (item): item is TypeAliasDeclaration =>
                item.kind === 'TypeAliasDeclaration' && item.name.text === name,
            ) as TypeAliasDeclaration,
        );
      const [a, b] = first === 'A' ? [alias('TA'), alias('TB')] : [alias('TB'), alias('TA')];
      keyOf(a);
      keyOf(b);
      const [tagA, tagB] = first === 'A' ? [a, b] : [b, a];
      const rest = (bits: number) =>
        Array.from({ length: width - 1 }, (_, at) =>
          literalType(Math.floor(bits / 2 ** (at + 1)) % 2 === 1),
        );
      const others = Array.from({ length: 2 ** width }, (_, bits) =>
        tupleType([bits % 2 === 0 ? tagA : tagB, ...rest(bits)]),
      ).slice(1);
      const all = tupleType([
        unionOf([tagA, tagB], noProgramRules),
        ...Array.from({ length: width - 1 }, () => named('Bool')),
      ]);
      return isBelow(all, unionOf(others, noProgramRules), noProgramRules);
    };
    expect(verdictKeyingFirst('B')).toBe(verdictKeyingFirst('A'));
  });
});

describe('Rule 4: unions merge by inclusion', () => {
  it('merges Array<Int> into Array<Int?>, and keeps a struct apart from its anonymous struct', () => {
    expect(typeText(unionOf([named('Array<Int>'), named('Array<Int?>')], rules))).toBe(
      'Array<Int?>',
    );
    expect(membersOf(unionOf([named('Pixel'), named('{ x: Int, y: Int }')], rules))).toHaveLength(
      2,
    );
  });

  it('keeps two spellings only factoring joins as two keys of one set', () => {
    const pairs = unionOf(
      [tupleType([intType, stringType]), tupleType([intType, named('Bool')])],
      rules,
    );
    const factored = tupleType([intType, unionOf([stringType, named('Bool')], rules)]);
    expect(keyOf(pairs)).not.toBe(keyOf(factored));
    expect(isBelow(pairs, factored, rules).kind).toBe('yes');
    expect(isBelow(factored, pairs, rules).kind).toBe('yes');
  });
});

describe('Rule 6: an any meet', () => {
  it("is the side inside the other, through the trait's variance", () => {
    expect(met('any(Conv<Int>)', 'any(Conv<Int?>)')).toBe(typeText(named('any(Conv<Int>)')));
  });
});

describe('Rule 8: a type argument alone never empties a type', () => {
  it.each(['Map<String, Never>', 'Array<Never>'])('%s holds a value', (type) => {
    expect(empty(type)).toBe('no');
  });

  it('empties a struct only through a required field', () => {
    expect(empty('Box<Never>')).toBe('yes');
    expect(empty('Res<Int, Never>')).toBe('no');
  });
});

describe('Rule 9: a type match meets by its relations', () => {
  it('meets a case with a difference matched whole as its left side, and one inside by variance', () => {
    const matching = stdProgramOf({
      'main.ista': [
        'struct Box<T> { v: T }',
        'type Tag<T> = match T:',
        '  case String: "str"',
        '  case _: "other"',
        'type BoxTag<T> = match T:',
        '  case Box<Int>: "box"',
        '  case _: "other"',
        'type B = Box<Int>',
      ].join('\n'),
    });
    const program = checkProgram(matching);
    const alias = (name: string) =>
      matching.modules
        .get(idOf('main.ista'))
        ?.tree.root.items.find(
          (item): item is TypeAliasDeclaration =>
            item.kind === 'TypeAliasDeclaration' && item.name.text === name,
        ) as TypeAliasDeclaration;
    const { typeRules } = program;
    const box = program.aliasedType(alias('B'));
    const nonzero = differenceOf(intType, literalType(0n), typeRules);
    const reduced = (name: string, argument: Type) =>
      typeText(typeRules.matchType(alias(name), [argument]));
    expect(reduced('Tag', differenceOf(stringType, literalType(''), typeRules))).toBe('"str"');
    expect(reduced('BoxTag', box)).toBe('"box"');
    // `Box` gives its argument, so a `Box` of a type within `Int` is within `Box<Int>` (proposal 22).
    expect(box.kind === 'nominal' && reduced('BoxTag', nominalType(box.entity, [nonzero]))).toBe(
      '"box"',
    );
  });

  it('fails a case an inferred part known to miss its bound rules out, though another part awaits', () => {
    const matching = stdProgramOf({
      'main.ista': [
        'struct Pair<A, B> { first: A, second: B }',
        'trait Named:',
        '  fn name(self: Self) -> String',
        'type Choose<T> = match T:',
        '  case Pair<infer B extends Named, String>: "pick"',
        '  case _: "other"',
        'type Awaiting<T> = Pair<Int, T>',
      ].join('\n'),
    });
    const program = checkProgram(matching);
    const alias = (name: string) =>
      matching.modules
        .get(idOf('main.ista'))
        ?.tree.root.items.find(
          (item): item is TypeAliasDeclaration =>
            item.kind === 'TypeAliasDeclaration' && item.name.text === name,
        ) as TypeAliasDeclaration;
    const awaiting = program.aliasedType(alias('Awaiting'));
    expect(typeText(program.typeRules.matchType(alias('Choose'), [awaiting]))).toBe('"other"');
  });
});

describe("Rule 10: a literal type's identity includes its base", () => {
  it('keeps an Int literal out of Float', () => {
    expect(isBelow(literalType(1n), named('Float'), rules).kind).toBe('no');
    expect(areDisjoint(literalType(1n), named('Float'), rules).kind).toBe('yes');
  });
});

describe('the strip after substitution (design 8)', () => {
  const t = named('T');
  const key = t.kind === 'parameter' ? t.declaration : undefined;
  const at = (given: Type): Substitution =>
    key === undefined ? new Map() : new Map([[key, given]]);
  const optional = named('Int?');
  const lowering = declaredTypesOf(checker);
  const entrances: readonly (readonly [
    string,
    (substitution: Substitution, type: Type) => Type,
  ])[] = [
    [
      'an instantiation',
      (substitution, type) => instantiationBy(substitution, checker).concrete(type),
    ],
    ['lowering', (substitution, type) => lowering.concreteIn(substitution, type)],
  ];

  it.each(entrances)('in %s reduces first, then drops every difference', (_, concrete) => {
    expect(typeText(concrete(at(optional), differenceOf(t, noneType, rules)))).toBe('Int');
    const coded = unionOf([differenceOf(t, literalType(0n), rules), stringType], rules);
    expect(typeText(concrete(at(intType), coded))).toBe('Int | String');
    expect(
      typeText(concrete(at(intType), tupleType([differenceOf(t, literalType(0n), rules)]))),
    ).toBe('(Int,)');
    expect(typeText(concrete(at(stringType), meetOf(t, intType, rules)))).toBe('Never');
  });
});
