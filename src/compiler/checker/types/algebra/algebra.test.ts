/**
 * The algebra's answers against proposal 21's rules, each asked cold: what each form means (Rule
 * 1's table), unions merging by inclusion (Rule 4), meets and differences reducing (Rule 6), empty
 * parts emptying the whole (Rule 8), and a literal's identity including its base (Rule 10); then
 * the budget, samples, constructors, the strip and recursive types merged after closing.
 */

import { describe, expect, it } from 'vitest';
import { resolveWrittenTypes } from '../../../../../test/written-types.test-kit.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type { TypeAliasDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import { constructorsOf } from '../../constructs/patterns/exhaustiveness/constructors-of.ts';
import { checkProgram } from '../../wiring/program/program-checking.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { typeText } from '../text/type-text.ts';
import { budgetAnswer, yesAnswer } from '../type/answers.ts';
import type { Type } from '../type/index.ts';
import { literalType } from '../type/literals.ts';
import { boolType, intType, neverType, noneType, stringType } from '../type/primitives.ts';
import { unfolded } from '../type/recursive-types.ts';
import { tupleType } from '../type/tuples.ts';
import {
  anyOf,
  differenceOf,
  mayBeNone,
  meetOf,
  optionalOf,
  presentPart,
  sampleOf,
  unionOf,
} from './index.ts';
import { withoutDifferences } from './layout.ts';
import { areDisjoint, equivalent, isBelow, isEmpty } from './questions.ts';
import { recursiveOf } from './recursion/index.ts';
import { universe } from './universe.test-kit.ts';

const { rules, named } = universe();
const below = (lower: string, upper: string) => isBelow(named(lower), named(upper), rules).kind;
const empty = (type: string) => isEmpty(named(type), rules).kind;
const met = (first: string, second: string) => typeText(meetOf(named(first), named(second), rules));
const without = (of: string, minus: string) =>
  typeText(differenceOf(named(of), named(minus), rules));
const joined = (...members: readonly string[]) => typeText(unionOf(members.map(named), rules));

describe("each form's values (Rule 1)", () => {
  it('puts a literal below its base, and Bool is true | false', () => {
    expect(below('"a"', 'String')).toBe('yes');
    expect(below('0', 'Int')).toBe('yes');
    expect(
      equivalent(named('Bool'), unionOf([named('true'), named('false')], rules), rules).kind,
    ).toBe('yes');
  });

  it('orders nominal instances by variance, an invariant one exactly', () => {
    expect(below('Box<0>', 'Box<Int>')).toBe('yes');
    expect(below('Box<Int?>', 'Box<Int>')).toBe('no');
    expect(below('Cell<Int>', 'Cell<Int?>')).toBe('no');
    expect(met('Cell<Int>', 'Cell<Int?>')).toBe('Never');
    expect(met('Box<Int>', 'Box<Int?>')).toBe('Box<Int>');
  });

  it('orders function types by structure, meeting at their greatest lower bound', () => {
    expect(below('fn(Int?) -> Int', 'fn(Int) -> Int')).toBe('yes');
    expect(below('fn(Int) -> Int', 'fn(Int) -> Int?')).toBe('yes');
    expect(below('fn(Int) -> Int', 'live fn(Int) -> Int')).toBe('yes');
    expect(below('sendable fn(Int) -> Int', 'fn(Int) -> Int')).toBe('yes');
    expect(below('fn(&Int) -> Int', 'fn(Int) -> Int')).toBe('no');
    expect(met('fn(Int) -> Int?', 'fn(String) -> Int')).toBe('fn(Int | String) -> Int');
    expect(met('fn(&Int) -> Int', 'fn(Int) -> Int')).toBe('Never');
    expect(met('fn(Int, ...A) -> Int', 'fn(Int, ...A) -> Int?')).toBe('fn(Int, ...A) -> Int');
  });

  it('holds in an any type the values meeting its traits, never covered by concrete types', () => {
    expect(below('Int', 'any(Show)')).toBe('yes');
    expect(below('String', 'any(Show)')).toBe('no');
    expect(below('any(Show & Stringable)', 'any(Show)')).toBe('yes');
    expect(below('any(Show)', 'Int | String')).toBe('no');
    expect(empty('any(Show) - Int')).toBe('no');
  });

  it('puts a type parameter below only what every instantiation is below', () => {
    expect(below('T', 'T | Int')).toBe('yes');
    expect(below('T', 'Int')).toBe('no');
    expect(below('U', 'any(Show)')).toBe('no');
    expect(below('T & Int', 'T')).toBe('yes');
    expect(below('T & Int', 'Int')).toBe('yes');
    expect(empty('T')).toBe('no');
    expect(typeText(named('T & Int'))).toBe('T & Int');
    expect(typeText(named('T - None'))).toBe('T - None');
  });

  it("puts a struct parameter's keys below String", () => {
    const program = stdProgramOf({ 'main.ista': 'fn keyed<S: {}>(key: keyof S): ()\n' });
    const checker = checkProgram(program);
    const [keyed] = program.modules.get(idOf('main.ista'))?.tree.root.items ?? [];
    const [key] = keyed?.kind === 'FunctionDeclaration' ? checker.parametersOf(keyed) : [];
    expect(key && isBelow(key.type, stringType, checker.typeRules).kind).toBe('yes');
  });

  it("puts a struct parameter's field below the type its entry gives (B139)", () => {
    const text = 'fn read<S: { meta: String, tag: Int }, K in "meta" | "tag">(meta: S[K]): ()\n';
    const program = stdProgramOf({ 'main.ista': text });
    const checker = checkProgram(program);
    const [read] = program.modules.get(idOf('main.ista'))?.tree.root.items ?? [];
    const [meta] = read?.kind === 'FunctionDeclaration' ? checker.parametersOf(read) : [];
    expect(meta?.type.kind).toBe('field');
    const either = unionOf([stringType, intType], checker.typeRules);
    expect(meta && isBelow(meta.type, either, checker.typeRules).kind).toBe('yes');
    expect(meta && isBelow(meta.type, boolType, checker.typeRules).kind).toBe('no');
  });
});

describe('a union (Rule 4)', () => {
  it('merges each member below another', () => {
    expect(joined('Box<0>', 'Box<Int>')).toBe('Box<Int>');
    expect(joined('sendable fn(Int) -> Int', 'fn(Int) -> Int')).toBe('fn(Int) -> Int');
    expect(joined('Array<Never>', 'Array<Int>')).toBe('Array<Int>');
    expect(joined('any(Show & Stringable)', 'any(Show)')).toBe('any(Show)');
    expect(joined('Int', 'any(Show)')).toBe('any(Show)');
    expect(typeText(unionOf([tupleType([neverType, intType]), intType], rules))).toBe('Int');
  });

  it('keeps apart members that only convert into one another', () => {
    expect(joined('Int', '(Int,)')).toBe('Int | (Int,)');
  });
});

describe('a meet and a difference (Rule 6)', () => {
  it('reduce where the rest is a normal form', () => {
    expect(without('Int?', 'None')).toBe('Int');
    expect(without('Int | String', 'Int')).toBe('String');
    expect(without('Bool', 'true')).toBe('false');
    expect(met('any(Show)', 'Int')).toBe('Int');
    expect(met('Int?', 'Int | String')).toBe('Int');
  });

  it('stay where the rest names no type, nested differences flattening', () => {
    expect(without('Int', '0')).toBe('Int - 0');
    expect(typeText(differenceOf(named('Int - 0'), named('1'), rules))).toBe('Int - (0 | 1)');
    expect(typeText(named('any(Show) - Int'))).toBe('any(Show) - Int');
    expect(without('(Int?, Bool)', '(None, Bool)')).toBe('(Int?, Bool) - (None, Bool)');
  });

  it('read two instantiations of one trait, neither holding the other, as one any type', () => {
    const both = meetOf(named('any(Conv<Int>)'), named('any(Conv<String>)'), rules);
    expect(both.kind).toBe('any');
    expect(typeText(both)).toBe('any(Conv<Int>) & any(Conv<String>)');
  });

  it('meet, remove and sample integer literals', () => {
    const code = named('Int - 0');
    expect(typeText(meetOf(code, named('0 | 1'), rules))).toBe('1');
    expect(isEmpty(meetOf(code, named('0'), rules), rules).kind).toBe('yes');
    expect(isBelow(named('1'), code, rules).kind).toBe('yes');
    const rest = differenceOf(code, named('1'), rules);
    const sample = sampleOf(rest, rules);
    expect(sample && typeText(sample)).toBe('2');
    expect(isBelow(differenceOf(named('0 | 1'), named('1'), rules), named('0'), rules).kind).toBe(
      'yes',
    );
  });

  it('read a meet of any types as one any type of both traits', () => {
    expect(met('any(Show)', 'any(Stringable)')).toBe('any(Show & Stringable)');
  });
});

describe('the None helpers', () => {
  it('make a type optional, take its part beside none, and say whether it may be none', () => {
    const optional = optionalOf(intType, rules);
    expect(typeText(optional)).toBe('Int?');
    expect(typeText(presentPart(optional, rules))).toBe('Int');
    expect(mayBeNone(optional, rules).kind).toBe('yes');
    expect(mayBeNone(intType, rules).kind).toBe('no');
    expect(mayBeNone(named('T'), rules).kind).toBe('yes');
    expect(mayBeNone(named('(None,)'), rules).kind).toBe('no');
  });
});

describe('an any type', () => {
  it('is a set of trait bounds, each once, one type in either order, printed as written', () => {
    const show = named('any(Show)');
    const stringable = named('any(Stringable)');
    if (show.kind !== 'any' || stringable.kind !== 'any') {
      throw new Error('The universe writes any types.');
    }
    const both = [...show.traitBounds, ...stringable.traitBounds];
    const reversed = anyOf([...both].reverse(), rules);
    expect(sameNormalForm(anyOf(both, rules), reversed)).toBe(true);
    expect(typeText(reversed)).toBe('any(Stringable & Show)');
    expect(anyOf([...both, ...both], rules).traitBounds).toHaveLength(2);
  });
});

describe('a required part with no values (Rule 8)', () => {
  it('empties its tuple, struct or variant, never an extern type', () => {
    expect(isEmpty(tupleType([neverType, intType]), rules).kind).toBe('yes');
    expect(empty('Void')).toBe('yes');
    expect(empty('Box<Never>')).toBe('yes');
    expect(empty('Res<Int, Never>')).toBe('no');
    expect(empty('Res<Never, Never>')).toBe('yes');
    expect(empty('Array<Never>')).toBe('no');
  });

  it('leaves an enum only its variants holding a value', () => {
    const constructors = constructorsOf(named('Res<Int, Never>'), rules);
    expect(
      constructors.kind === 'variants' && constructors.variants.map(({ name }) => name),
    ).toEqual(['Ok']);
  });
});

describe("a literal type's identity (Rule 10)", () => {
  it('includes its base', () => {
    expect(areDisjoint(literalType(1n), literalType('1'), rules).kind).toBe('yes');
    expect(isBelow(literalType(1n), stringType, rules).kind).toBe('no');
  });
});

describe('a question past its budget', () => {
  it('answers budget alike cold and warm', () => {
    const deep = (depth: number): Type => (depth === 0 ? intType : tupleType([deep(depth - 1)]));
    const nested = deep(150);
    expect(isEmpty(nested, rules)).toBe(budgetAnswer);
    expect(isEmpty(nested, rules)).toBe(budgetAnswer);
    expect(isBelow(nested, deep(150), rules).kind).toBe('yes');
  });
});

describe('a sample', () => {
  it('names a value of the type, where a one-value type names one', () => {
    const sampled = (type: Type) => {
      const sample = sampleOf(type, rules);
      return sample && typeText(sample);
    };
    expect(sampled(named('Int - 0'))).toBe('1');
    expect(sampled(named('String - ""'))).toBe('"a"');
    expect(sampled(differenceOf(named('(Int?, Bool)'), named('(None, Bool)'), rules))).toBe(
      '(0, true)',
    );
    expect(sampled(named('any(Show)'))).toBeUndefined();
    expect(sampled(neverType)).toBeUndefined();
  });
});

describe('a large union', () => {
  // Quadratic merging took minutes here (P59); grouping members by component keeps it linear.
  it('merges only members that can hold one another', () => {
    const strings = Array.from({ length: 1000 }, (_, index) => literalType(`s${index}`));
    const tuples = Array.from({ length: 4096 }, (_, index) =>
      tupleType([...index.toString(2).padStart(12, '0')].map((bit) => literalType(bit === '1'))),
    );
    const union = unionOf(
      [...strings, ...tuples, tupleType([named('Bool'), named('Bool')])],
      rules,
    );
    expect(union.kind === 'union' ? union.members.length : 0).toBe(5097);
  });
});

describe('a type laid out', () => {
  it('drops its differences, merging what they kept apart', () => {
    const code = named('Int - 0');
    expect(typeText(withoutDifferences(unionOf([code, stringType], rules), rules))).toBe(
      'Int | String',
    );
    expect(typeText(withoutDifferences(tupleType([code, noneType]), rules))).toBe('(Int, None)');
    expect(withoutDifferences(named('(Int, String)'), rules)).toBe(named('(Int, String)'));
  });
});

describe('a recursive type', () => {
  it('merges its members by inclusion once closed', () => {
    const program = stdProgramOf({ 'main.ista': 'type A = (Int, A) | (Int?, A) | None\n' });
    const checker = checkProgram(program);
    const [alias] = program.modules.get(idOf('main.ista'))?.tree.root.items ?? [];
    const closed = checker.aliasedType(alias as TypeAliasDeclaration);
    expect(closed.kind).toBe('recursive');
    if (closed.kind !== 'recursive') {
      return;
    }
    const { graph } = closed;
    const [merged] = recursiveOf({
      bodies: graph.nodes,
      placeholderOf: (type) =>
        type.kind === 'recursive' && type.graph === graph ? type.node : undefined,
      labels: graph.labels,
      rules: checker.typeRules,
    });
    const body = merged?.kind === 'recursive' ? merged.graph.nodes[merged.node] : undefined;
    expect(body?.kind === 'union' ? body.members.length : 0).toBe(2);
  });

  it('builds a meet and a difference its parameter makes known as their constructors do (B138)', () => {
    const declarations = [
      'type L<T> = T & (Int, L<T>)?',
      'type Q = Int & (Int, Q)?',
      'type D<T> = (T - None, D<T>)?',
    ];
    const { checker, types } = resolveWrittenTypes(['L<Int>', 'Q', 'D<Int?>'], declarations);
    const [substituted, written, difference] = types.map(unfolded);
    // Substituting gives what the type written with its argument gives: here no value at all.
    expect(
      substituted !== undefined && written !== undefined && sameNormalForm(substituted, written),
    ).toBe(true);
    expect(substituted === undefined ? undefined : isEmpty(substituted, checker.typeRules)).toEqual(
      yesAnswer,
    );
    const pair =
      difference?.kind === 'union'
        ? difference.members.find((each) => each.kind === 'tuple')
        : undefined;
    expect(pair?.kind === 'tuple' ? typeText(pair.elements[0] ?? pair) : undefined).toBe('Int');
  });
});
