/**
 * Meeting constraints (§8.1, §8.2): a required field is met by a struct's field of the same name
 * and type, a required function by a function declared beside the type or the trait, with the
 * required result, the same wherever the constraint is met, Sendable is derived from what a type
 * holds (§7.4), and a recursive struct or union meets a struct constraint or member trait
 * coinductively while non-contractive witness cycles report 5114.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { directFunction } from '../../../binder/function-names.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { checkedApart, codesOf, reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { intType, stringType } from '../../types/type/primitives.ts';
import { checkProgram } from '../../wiring/program/program-checking.ts';
import { callWithTypes } from '../applying/silent-choice.ts';
import { formNodeLibrary } from './conformance.test-kit.ts';

const { endlessConformance, notConforming, unmetCondition, unownedWitness } = checkerDiagnostics;

/**
 * Whether `text` meets its constraints, reporting nothing else but the warning a function of a
 * module owning neither type nor trait gets where it would be the witness passed over.
 */
function unmet(text: string, others: Readonly<Record<string, string>> = {}): boolean {
  const { codes } = reported(text, others);
  const unexpected = (code: number) => code !== notConforming.code && code !== unownedWitness.code;
  if (codes.some(unexpected)) {
    throw new Error(`Unexpected diagnostics ${codes.join(', ')} in:\n${text}`);
  }
  return codes.includes(notConforming.code);
}

const fieldTypes = [
  ['Int', '1'],
  ['String', '"a"'],
  ['Int?', 'none'],
  ['(Int, Int)', '(1, 2)'],
] as const;

const fields = fc.record({
  name: fc.constantFrom('cents', 'label'),
  type: fc.constantFrom(...fieldTypes),
});

describe('a required field', () => {
  it("is met by a struct's field of the same name whose type is within the required one, named or not (proposal 22, Rule 1)", () => {
    fc.assert(
      fc.property(fields, fields, fc.boolean(), (required, declared, isNamed) => {
        const [declaredType, value] = declared.type;
        const field = `${declared.name}: ${declaredType}`;
        const type = isNamed ? 'Item' : `struct { ${field} }`;
        const text = [
          `trait Priced { ${required.name}: ${required.type[0]} }`,
          `struct Item { ${field} }`,
          'fn priceOf<T: Priced>(item: T) -> Int: 1',
          'fn main() -> Int:',
          `  const item: ${type} = ${isNamed ? 'Item' : 'struct'}{${declared.name}: ${value}}`,
          '  priceOf(item)',
        ].join('\n');
        // Of the field types, only `Int` is within another: `Int?`.
        const within =
          required.type === declared.type ||
          (declared.type[0] === 'Int' && required.type[0] === 'Int?');
        expect(unmet(text)).toBe(!(required.name === declared.name && within));
      }),
      { numRuns: 40 },
    );
  });
});

describe('declared witness constraints and typed calls', () => {
  it('reports the unmet constraint on a declared witness instead of reporting the witness missing', () => {
    const text = [
      'from "/std/json" import * as json',
      'struct Point { x: Int, y: Int }',
      'struct Box<T> { value: T }',
      'fn toJson<T: Stringable>(self: Box<T>) -> json.Json: json.encodeText(self.value)',
      'fn main() -> String: json.stringify(Box{value: Point{x: 1, y: 2}})',
    ].join('\n');
    const diagnostics = stdProgramOf({ 'main.ista': text });
    const checked = checkProgram(diagnostics).diagnosticsOf(idOf('main.ista'));
    expect(checked.map((each) => each.message)).toEqual([
      expect.stringContaining('Point') && expect.stringContaining('Stringable'),
    ]);
  });

  it('callWithTypes sizes arguments per candidate when overloads differ in arity', () => {
    const program = stdProgramOf({
      'main.ista': ['fn pick<T>(a: T) -> T: a', 'fn pick<T, U>(a: T, b: U) -> U: b'].join('\n'),
    });
    const checker = checkedApart(program);
    const entity = checker.bindings.exportsOf(idOf('main.ista')).get('pick');
    const overloads = entity?.kind === 'functions' ? entity.overloads : [];
    const candidates = overloads.map(directFunction);
    const chosen = callWithTypes(checker, candidates, [intType, stringType]);
    expect(chosen?.function).toBe(overloads[1]);
  });
});

describe('coinductive struct-constraint and union-member conformance', () => {
  const formBuilderBase = [
    formNodeLibrary,
    'struct CategoryModel { name: Field<String>, children: List<Group<CategoryModel>> }',
    'fn categoryModel() -> Group<CategoryModel>:',
    '  Group{fields: CategoryModel{name: new Field<String>{}, children: new List<Group<CategoryModel>>{make: fn(): categoryModel()}}}',
  ].join('\n');

  it('still refuses blanket, mutual-blanket and expanding witness cycles with 5114, and reports 5134 on a truly failing field', () => {
    const single =
      'trait Bad { fn act(self: Self) -> Int }\nfn act<T: Bad>(self: T) -> Int: self.act()\nfn main() -> Int: 1.act()';
    const mutual =
      'trait A { fn a(self: Self) -> Int }\ntrait B { fn b(self: Self) -> Int }\nfn a<T: B>(self: T) -> Int: self.b()\nfn b<T: A>(self: T) -> Int: self.a()\nfn main() -> Int: 1.a()';
    const expanding =
      'trait Bad<U> { fn act(self: Self, u: U) -> Int }\nstruct Box<T> { value: T }\nfn act<T, U: Bad<Box<U>>>(self: Box<T>, u: U) -> Int: u.act(Box{value: u})\nfn main() -> Int: Box{value: 1}.act(Box{value: 2})';
    const endlessInStruct =
      'trait Show { fn show(self: Self) -> String }\nstruct Badge { label: String }\nfn show<T: Show>(self: T) -> String: "?"\nstruct Group<S: { [_]: Show }> { fields: S }\nfn main(g: Group<{ badge: Badge }>) -> Int: 0';
    expect(codesOf(single)).toEqual([endlessConformance.code]);
    expect(codesOf(mutual)).toEqual([endlessConformance.code]);
    expect(codesOf(expanding)).toEqual([endlessConformance.code]);
    expect(codesOf(endlessInStruct)).toEqual([endlessConformance.code]);
    fc.assert(
      fc.property(fc.constantFrom('Field<Int>', 'Int'), (extraType) => {
        const { codes } = reported(
          `${formBuilderBase}\nstruct Rec { children: List<Group<Rec>>, extra: ${extraType} }\nfn check(g: Group<Rec>): ()`,
        );
        expect(codes).toEqual(
          extraType === 'Field<Int>' ? [] : expect.arrayContaining([unmetCondition.code]),
        );
      }),
      { numRuns: 4 },
    );
  });
});

// Ranking two overloads as declared judges their bounds, never by a witness search that chooses
// between the same two again.
