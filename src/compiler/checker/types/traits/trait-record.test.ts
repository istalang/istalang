/**
 * A trait's requirements in their one order (§8.2), and the witness a type meets each with at the
 * requirement's position: a function's call; a getter requirement's field the type stores, or else
 * the getter giving it, decided once, whatever order the trait declares them in.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { programModule } from '../../../program/modules.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type { TraitDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import { checkedApart, parameterTypesOf } from '../../check.test-kit.ts';
import { searchSite } from '../../contexts/use-site.ts';
import { witnessesFor } from '../../resolution/conformance/witnesses/root-goals.ts';
import type { Witness } from '../../surface/calls/resolved-call.ts';
import { typeText } from '../text/type-text.ts';
import type { Type } from '../type/index.ts';
import { positionOf } from './trait-record.ts';

const program = stdProgramOf({
  'main.ista': [
    'trait Sized:',
    '  type Unit',
    '  size: Int',
    '  fn label(self: Self) -> String',
    '  weight: Array<Self>',
    '',
    'struct Stored:',
    '  type Unit = Int',
    '  size: Int',
    '  weight: Array<Stored>',
    'fn label(self: Stored) -> String: "stored"',
    '',
    'struct Box:',
    '  type Unit = Int',
    '  items: Array<Int>',
    'fn get size(self: Box) -> Int: self.items.length()',
    'fn get weight(self: Box) -> Array<Box>: []',
    'fn label(self: Box) -> String: "box"',
    '',
    'fn given(stored: Stored, box: Box): ()',
  ].join('\n'),
});
const checker = checkedApart(program);
const sized = programModule(program, idOf('main.ista')).tree.root.items.find(
  (item): item is TraitDeclaration => item.kind === 'TraitDeclaration',
) as TraitDeclaration;
const record = checker.traitRecordOf(sized);
const [stored, box] = parameterTypesOf(checker, program, 'given') as [Type, Type];

/** Each witness of `type` meeting `Sized`, as its kind and what it names. */
function witnessesOf(type: Type): readonly string[] | undefined {
  const site = searchSite(checker);
  return witnessesFor(site, type, { trait: sized, arguments: [] })?.map(shown);
}

/** `witness` as its kind and the field or function it names. */
function shown(witness: Witness): string {
  return witness.kind === 'field'
    ? `field ${witness.field}`
    : `call ${witness.call.function.name.text}`;
}

describe("a trait's record (§8.2)", () => {
  it('lists its functions, then its getters, then its associated types, each in its order', () => {
    expect(record.requirements.map(({ kind, name }) => `${kind} ${name}`)).toEqual([
      'function label',
      'getter size',
      'getter weight',
      'associated Unit',
    ]);
  });

  it("holds a getter's result as the trait declares it, in its own Self", () => {
    const results = record.requirements.flatMap((each) =>
      each.kind === 'getter' ? [typeText(each.result)] : [],
    );
    expect(results).toEqual(['Int', 'Array<Self>']);
  });

  it("places each requirement where its witness stands among a constraint's", () => {
    expect(
      ['label', 'size', 'weight'].map((name) => positionOf(record, kindOf(name), name)),
    ).toEqual([0, 1, 2]);
    expect(positionOf(record, 'getter', 'label')).toBe(-1);
  });
});

describe("a type's witnesses of a trait with getter requirements (§8.2)", () => {
  it('meets a getter requirement by a field it stores', () => {
    expect(witnessesOf(stored)).toEqual(['call label', 'field size', 'field weight']);
  });

  it('meets a getter requirement by its getter where it stores no field of the name', () => {
    expect(witnessesOf(box)).toEqual(['call label', 'call size', 'call weight']);
  });
});

/** The kind of `Sized`'s requirement `name`. */
function kindOf(name: string) {
  return name === 'label' ? 'function' : 'getter';
}
